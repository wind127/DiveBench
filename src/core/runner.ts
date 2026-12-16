import { type Agent, EndSession, InvalidAction, type Observation } from '../agents/protocol'
import { type Sensor } from '../render/sensor'
import { Trial } from './engine'
import { expand } from './commands'
import {
  type Call,
  type Command,
  type Cost,
  DECISION,
  type Decision,
  type Environment,
  MAX_CALLS,
  type Settings,
  type Team,
  UNKNOWN,
  FREE,
  type TimedInput,
  STREAM_DECISION,
} from './spec'
import { type Episode, record } from './record'

export interface ClockSource {
  now(): number
  wait(ms: number, signal: AbortSignal): Promise<void>
}
export function wallClock(epoch = performance.now()): ClockSource {
  return {
    now: () => Math.max(0, Math.floor(performance.now() - epoch)),
    wait(ms, signal) {
      return new Promise<void>((resolve) => {
        if (signal.aborted || ms <= 0) {
          resolve()
          return
        }
        const done = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', done)
          resolve()
        }
        const timer = setTimeout(done, ms)
        signal.addEventListener('abort', done, { once: true })
      })
    },
  }
}
export function virtualClock(): ClockSource {
  let at = 0
  return {
    now: () => at,
    wait: async (ms) => {
      at += Math.max(0, ms)
    },
  }
}
type SessionOptions = {
  settings: Settings
  env: Environment
  agent: Agent
  sensor: Sensor
  clock?: ClockSource
  onError?: (e: unknown) => void
  onInput?: (event: TimedInput) => void
}

async function decideUntil(
  agent: Agent,
  frame: Observation,
  remaining: number,
  parent: AbortSignal,
  feed?: (signal: AbortSignal) => Promise<never>,
) {
  const cancel = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => cancel.abort()
  parent.addEventListener('abort', stop, { once: true })
  try {
    const expired = new Promise<never>((_, reject) => {
      cancel.signal.addEventListener('abort', () => reject(new Error('Decision interrupted')), {
        once: true,
      })
      timer = setTimeout(stop, remaining)
    })
    const decision = agent.decide(frame, cancel.signal)
    return await Promise.race(feed ? [decision, expired, feed(cancel.signal)] : [decision, expired])
  } finally {
    clearTimeout(timer)
    parent.removeEventListener('abort', stop)
    if (feed) cancel.abort()
  }
}

/** Shared by the live site and the CLI. A spectator may advance the display while a request is pending. */
export class Session {
  readonly trial: Trial
  readonly calls: Call[] = []
  readonly controller = new AbortController()
  readonly clock: ClockSource
  private started = false
  constructor(readonly options: SessionOptions) {
    this.trial = new Trial(options.settings)
    if (options.env.clock === 'virtual' && options.agent.info.kind !== 'vision')
      throw new Error('External agents require wall time')
    if ((options.agent.info.kind === 'stream') !== !!options.agent.stream)
      throw new Error('A streaming agent requires a live camera')
    this.clock = options.clock ?? (options.env.clock === 'virtual' ? virtualClock() : wallClock())
  }
  refresh() {
    this.trial.tick(this.clock.now())
    if (this.trial.done) this.controller.abort()
    return this.trial
  }
  cancel(reason: 'cancelled' | 'lost_focus' = 'cancelled') {
    this.trial.press(this.clock.now(), { type: 'stop', reason })
    this.controller.abort()
  }
  steer(team: Team) {
    return this.trial.press(this.clock.now(), { type: 'steer', team })
  }
  private async until(at: number) {
    const t = this.trial
    const target = Math.min(t.limit, at)
    while (!t.done && this.clock.now() < target && !this.controller.signal.aborted) {
      await this.clock.wait(target - this.clock.now(), this.controller.signal)
    }
    this.refresh()
  }
  private async feed(frames: number[], signal: AbortSignal): Promise<never> {
    const { agent, env, sensor } = this.options
    let next = frames[0]! + env.intervalMs
    while (!signal.aborted && !this.trial.done) {
      const wait = next - this.clock.now()
      if (wait > 0) {
        await this.clock.wait(wait, signal)
        continue
      }
      const t = this.refresh()
      if (t.done || signal.aborted) break
      next = t.now + env.intervalMs
      if (!agent.stream!.writable()) continue
      const frame = sensor(t)
      if (this.refresh().done || signal.aborted) break
      agent.stream!.send(frame)
      frames.push(frame.elapsedMs)
      // Yield even if PNG encoding exhausted the entire interval.
      await this.clock.wait(1, signal)
    }
    throw new Error('Camera stopped')
  }
  private account(capturedAt: number, usage: Cost, actions: Command[], frames?: number[]) {
    this.calls.push({
      capturedAt,
      returnedAt: this.trial.now,
      usage,
      actions,
      ...(frames ? { frames } : {}),
    })
  }
  async run(): Promise<Episode> {
    if (this.started) throw new Error('Session already started')
    this.started = true
    try {
      return await this.execute()
    } finally {
      this.controller.abort()
      this.options.agent.stream?.close()
    }
  }
  private async execute(): Promise<Episode> {
    const { env, agent, sensor, onError, onInput } = this.options
    const t = this.trial
    while (!this.refresh().done) {
      if (this.calls.length >= Math.min(env.callLimit, MAX_CALLS)) {
        t.press(t.now, { type: 'stop', reason: 'call_limit' })
        break
      }
      const capturedAt = t.now
      const frames = agent.stream ? [capturedAt] : undefined
      let decision: Decision
      try {
        const observation = sensor(t)
        this.refresh()
        if (t.done) break
        const result =
          env.clock === 'virtual'
            ? await agent.decide(observation, this.controller.signal)
            : await decideUntil(
                agent,
                observation,
                t.limit - t.now,
                this.controller.signal,
                frames ? (signal) => this.feed(frames, signal) : undefined,
              )
        let basis = capturedAt
        if (frames) {
          const reply = STREAM_DECISION.parse(result)
          if (!frames.includes(reply.frameMs)) throw new Error('Unknown frame for this decision')
          basis = reply.frameMs
          decision = reply
        } else decision = DECISION.parse(result)
        this.refresh()
        this.account(basis, decision.usage ?? UNKNOWN, decision.actions, frames)
      } catch (e) {
        this.refresh()
        this.account(
          capturedAt,
          e instanceof EndSession || e instanceof InvalidAction
            ? e.usage
            : agent.unmetered
              ? FREE
              : UNKNOWN,
          [],
          frames,
        )
        if (!t.done) {
          const stopped = e instanceof EndSession
          t.press(t.now, { type: 'stop', reason: stopped ? 'agent_stopped' : 'agent_error' })
          if (!stopped) onError?.(e)
        }
        break
      }
      if (t.done) break
      const returned = t.now
      const plan = expand(decision.actions, env.delayMs)
      for (const step of plan.steps) {
        await this.until(returned + step.offset)
        if (t.done) break
        t.press(t.now, step.input)
        onInput?.(t.inputs.at(-1)!)
      }
      if (!t.done)
        await this.until(
          Math.max((frames?.at(-1) ?? capturedAt) + env.intervalMs, returned + plan.duration),
        )
    }
    return record(t, agent.info, env, this.calls)
  }
}
