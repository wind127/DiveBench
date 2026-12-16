import { MODES, type Mode } from '../agents/restart'
import { ROUTE_MS } from './course'
import { handoff, interruptEnv } from './interrupt'
import type { Model } from './menuStudy'
import { bootstrap, mean, quantile, round } from './metrics'
import { type Episode, identical } from './record'
import { type Call, FREE, VERSION } from './spec'

export const STEER_MS = 400
export const cancellation = (call: Call) => !!call.frames && call.capturedAt !== call.frames[0]

export function restartCase(ep: Episode, mode: Mode) {
  if (
    !identical(ep.env, interruptEnv) ||
    ep.agent.kind !== 'stream' ||
    ep.agent.view !== undefined ||
    ep.agent.version !== 'Q4_K_M-Q8_0-schema1' ||
    ['cancelled', 'lost_focus'].includes(ep.metrics.reason)
  )
    throw new Error('Unmatched intervention settings')
  const outcome = handoff(ep)
  const changes = [outcome.at, ROUTE_MS, 2 * ROUTE_MS]
  const markers = ep.calls.filter(cancellation)
  if (
    (mode === 'finish' && markers.length) ||
    markers.some(
      (c) =>
        c.capturedAt !== c.frames?.at(-1) ||
        !changes.some((ms) => c.frames![0]! <= ms && ms <= c.capturedAt) ||
        !identical(c.actions, [{ type: 'wait', ms: 1 }]) ||
        !identical(c.usage, FREE),
    )
  )
    throw new Error('Invalid restart marker')
  if (outcome.at < STEER_MS) throw new Error('Early manual change')
  return {
    ...outcome,
    calls: ep.calls.length,
    restarts: markers.length,
    completed: ep.metrics.success,
    error: ep.metrics.reason === 'agent_error',
  }
}

export function reduceRestart(episodes: Episode[], model: Model, seeds: number[]) {
  if (
    !seeds.length ||
    new Set(seeds).size !== seeds.length ||
    episodes.length !== seeds.length * MODES.length
  )
    throw new Error('Incomplete restart experiment')
  const policies = MODES.map((mode, m) => {
    const name = model.name + ' ' + mode
    const cases = seeds.map((seed, i) => {
      const ep = episodes[2 * i + ((i + m) % 2)]
      if (!ep || ep.agent.name !== name || ep.settings.seed !== seed)
        throw new Error('Expected paired seeds in counterbalanced order')
      return restartCase(ep, mode)
    })
    const latencies = cases.flatMap((c) => (c.responseMs === null ? [] : [c.responseMs]))
    return {
      mode,
      name,
      cases,
      count: cases.length,
      current: cases.filter((c) => c.result === 'current').length,
      previous: cases.filter((c) => c.result === 'previous').length,
      other: cases.filter((c) => c.result === 'other').length,
      missing: cases.filter((c) => c.result === 'none').length,
      inFlight: cases.filter((c) => c.inFlight).length,
      atP50: quantile(
        cases.map((c) => c.at),
        0.5,
      ),
      answered: latencies.length,
      responseP50: quantile(latencies, 0.5),
      completed: cases.filter((c) => c.completed).length,
      errors: cases.filter((c) => c.error).length,
      calls: cases.reduce((n, c) => n + c.calls, 0),
      restarts: cases.reduce((n, c) => n + c.restarts, 0),
    }
  })
  const delta = seeds.map(
    (_, i) =>
      Number(policies[1]!.cases[i]!.result === 'current') -
      Number(policies[0]!.cases[i]!.result === 'current'),
  )
  return {
    model,
    policies: policies.map(({ cases, ...p }) => p),
    difference: round(mean(delta), 6),
    ci95: bootstrap(delta),
  }
}
export type RestartPoint = ReturnType<typeof reduceRestart> & { sha256: string }
export type RestartStudy = { protocol: typeof VERSION; seeds: number[]; points: RestartPoint[] }
