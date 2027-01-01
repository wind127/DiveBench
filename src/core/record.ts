import { z } from 'zod'
import { restore, Trial } from './engine'
import { expand } from './commands'
import { timing } from './timing'
import { SUITE, type SuiteId, checkAgentKind, getSuite } from './suites'
import {
  AGENT_INFO,
  type AgentInfo,
  CALL,
  type Call,
  COST,
  ENVIRONMENT,
  type Environment,
  EVENT,
  MAX_CALLS,
  MAX_INPUTS,
  SETTINGS,
  timeValue,
  VERSION,
  TASKS,
  ERRORS,
} from './spec'
import { bootstrap, byTask, mean, measure, round, summarize } from './metrics'

const count = z.number().int().min(0).max(100000)
const fraction = z.number().min(0).max(1)
const METRICS = z.strictObject({
  success: z.boolean(),
  reason: z.enum([...ERRORS, 'completed']),
  score: z.number().min(0).max(100),
  durationMs: timeValue,
  correct: count,
  attempts: count,
  accuracy: fraction,
  progress: fraction,
  cueCount: count,
  responseMs: z.array(timeValue).max(MAX_INPUTS + 5),
  interruptionCount: count,
  interruptMs: z.array(timeValue).max(MAX_INPUTS + 5),
  stale: count,
  actionsPerSecond: z.number().nonnegative(),
  cost: COST,
})
const EPISODE = z.strictObject({
  protocol: z.literal(VERSION),
  agent: AGENT_INFO,
  env: ENVIRONMENT,
  settings: SETTINGS,
  events: z.array(z.strictObject({ at: timeValue, input: EVENT })).max(MAX_INPUTS),
  calls: z.array(CALL).max(MAX_CALLS),
  metrics: METRICS,
})
export type Episode = z.infer<typeof EPISODE>
export const COLLECTION = z.strictObject({
  protocol: z.literal(VERSION),
  suite: SUITE.optional(),
  episodes: z.array(EPISODE).min(1).max(5000),
})
export type Collection = z.infer<typeof COLLECTION>
export const collection = (episodes: Episode[], suite?: SuiteId): Collection => ({
  protocol: VERSION,
  ...(suite ? { suite } : {}),
  episodes,
})
export const costKnown = (agent: AgentInfo, calls: Call[]) =>
  agent.kind === 'vision' || calls.length > 0
export const record = (
  trial: Trial,
  agent: AgentInfo,
  env: Environment,
  calls: Call[] = [],
): Episode => ({
  protocol: VERSION,
  agent,
  env,
  settings: trial.settings,
  events: trial.inputs,
  calls,
  metrics: measure(trial, calls, costKnown(agent, calls)),
})
export const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  )
export const identical = (a: unknown, b: unknown) => canonical(a) === canonical(b)

export function verifyEpisode(ep: Episode) {
  if (ep.env.clock === 'virtual' && ep.agent.kind !== 'vision')
    throw new Error('Only reference policies can use the virtual clock')
  const desktop = ep.agent.kind === 'desktop' || ep.agent.kind === 'human'
  if ((ep.env.surface === 'desktop') !== desktop || (desktop && ep.calls.length))
    throw new Error('Invalid desktop evidence')
  if (
    desktop &&
    (ep.env.delayMs !== 0 ||
      ['agent_error', 'agent_stopped', 'call_limit'].includes(ep.metrics.reason))
  )
    throw new Error('A desktop session cannot report an adapter delay or termination')
  const t = restore(ep.settings, ep.events, ep.metrics.durationMs)
  if (!t.done || t.inputs.length !== ep.events.length || t.now !== ep.metrics.durationMs)
    throw new Error('Incomplete or extraneous trace')
  if (!desktop) verifyDecisions(ep)
  if (!identical(ep.metrics, measure(t, ep.calls, costKnown(ep.agent, ep.calls))))
    throw new Error('Reported metrics do not match replay')
  return t
}

function verifyDecisions(ep: Episode) {
  const { env, calls, metrics } = ep
  if (
    calls.length > env.callLimit ||
    (metrics.reason === 'call_limit' && calls.length !== env.callLimit)
  )
    throw new Error('Decision limit mismatch')
  const failed = metrics.reason === 'agent_error' || metrics.reason === 'agent_stopped'
  const byInput = metrics.success || metrics.reason === 'input_limit'
  if (failed && calls.at(-1)?.actions.length !== 0)
    throw new Error('Adapter termination requires the final empty decision')
  const inputs = ep.events.filter((e) => e.input.type !== 'steer' && e.input.type !== 'stop')
  const fixed = env.clock === 'virtual'
  let earliest = 0,
    index = 0
  for (const [i, c] of calls.entries()) {
    if ((ep.agent.kind === 'stream') !== !!c.frames)
      throw new Error('Frame log does not match the controller')
    if (c.frames) {
      const frames = c.frames
      if (
        frames[0]! < earliest ||
        frames.at(-1)! > c.returnedAt ||
        !frames.includes(c.capturedAt) ||
        frames.some((ms, j) => j > 0 && ms - frames[j - 1]! < env.intervalMs)
      )
        throw new Error('Invalid camera frame timing')
    }
    if (
      c.capturedAt < earliest ||
      c.returnedAt < c.capturedAt ||
      c.returnedAt > metrics.durationMs ||
      (fixed && (c.capturedAt !== earliest || c.returnedAt !== c.capturedAt))
    )
      throw new Error('Invalid decision timing')
    if (
      !c.actions.length &&
      (i !== calls.length - 1 ||
        c.returnedAt !== metrics.durationMs ||
        byInput ||
        metrics.reason === 'call_limit')
    )
      throw new Error('An empty decision must terminate the run')
    if (byInput && index === inputs.length) throw new Error('Decision after the final input')
    const plan = expand(c.actions, env.delayMs)
    earliest = Math.max(
      (c.frames?.at(-1) ?? c.capturedAt) + env.intervalMs,
      c.returnedAt + plan.duration,
    )
    for (const step of plan.steps) {
      const event = inputs[index]
      if (!event) {
        if (i !== calls.length - 1 || metrics.reason === 'call_limit')
          throw new Error('Missing delivered action')
        if (fixed && c.returnedAt + step.offset < metrics.durationMs)
          throw new Error('Dropped virtual action')
        break
      }
      const due = c.returnedAt + step.offset
      if (!identical(step.input, event.input) || event.at < due || (fixed && event.at !== due))
        throw new Error('Action does not match its decision and delivery time')
      earliest = Math.max(earliest, event.at)
      index++
    }
  }
  if (
    metrics.reason === 'call_limit' &&
    (metrics.durationMs < earliest || (fixed && metrics.durationMs !== earliest))
  )
    throw new Error('Stopped before the last plan finished')
  if (fixed && metrics.reason === 'time_limit' && earliest < metrics.durationMs)
    throw new Error('Missing virtual decision before the deadline')
  if (index !== inputs.length) throw new Error('Input without a corresponding decision')
}

export function verify(value: unknown): Collection {
  const data = COLLECTION.parse(value)
  for (const [i, ep] of data.episodes.entries()) {
    try {
      verifyEpisode(ep)
    } catch (err) {
      throw new Error(
        'Episode ' + (i + 1) + ': ' + (err instanceof Error ? err.message : 'invalid'),
      )
    }
  }
  if (data.suite) checkSuite(data.suite, data.episodes)
  return data
}
export function parseEvidence(raw: string) {
  if (raw.length > 64 * 1024 * 1024) throw new Error('Evidence file exceeds 64 MiB')
  return verify(JSON.parse(raw))
}

const key = (ep: Episode) => ep.settings.task + '-' + ep.settings.seed
export function assertComparable(episodes: Episode[], full = false) {
  if (!episodes.length) throw new Error('Empty comparison')
  const first = episodes[0]!
  const environment = canonical(first.env)
  const byAgent = new Map<string, Episode[]>()
  const seen = new Map<string, Set<string>>()
  const cases = new Set<string>()
  for (const ep of episodes) {
    if (canonical(ep.env) !== environment || ep.settings.pace !== first.settings.pace)
      throw new Error('Clock, surface, timing and pace must match')
    if (
      ep.events.some(
        (e) =>
          e.input.type === 'steer' ||
          (e.input.type === 'stop' && ['cancelled', 'lost_focus'].includes(e.input.reason)),
      )
    ) {
      throw new Error('Operator-edited or interrupted runs are exhibition only')
    }
    const row = byAgent.get(ep.agent.name) ?? []
    if (row.length && !identical(row[0]!.agent, ep.agent))
      throw new Error('One version per agent name')
    const keys = seen.get(ep.agent.name) ?? new Set<string>()
    const id = key(ep)
    if (keys.has(id)) throw new Error('Duplicate agent, task and seed')
    keys.add(id)
    seen.set(ep.agent.name, keys)
    cases.add(id)
    row.push(ep)
    byAgent.set(ep.agent.name, row)
  }
  const seeds = [...new Set(episodes.map((e) => e.settings.seed))].sort((a, b) => a - b)
  const tasks = new Set(episodes.map((e) => e.settings.task))
  if (full && cases.size !== TASKS.length * seeds.length)
    throw new Error('Public submissions require every task for every seed')
  if (cases.size !== tasks.size * seeds.length)
    throw new Error('Every seed needs the same set of tasks for a paired comparison')
  if ([...byAgent.values()].some((row) => row.length !== cases.size))
    throw new Error('Agents must share exactly the same cases')
  return { byAgent, seeds }
}

export function checkSuite(name: string, episodes: Episode[]) {
  const suite = getSuite(name)
  const { byAgent, seeds } = assertComparable(episodes, true)
  for (const group of byAgent.values()) checkAgentKind(name, group[0]!.agent)
  if (
    !identical(episodes[0]!.env, suite.env) ||
    episodes[0]!.settings.pace !== suite.pace ||
    !identical(
      seeds,
      [...suite.seeds].sort((a, b) => a - b),
    )
  )
    throw new Error('Settings or seed set differ from ' + name)
}

export function rank(episodes: Episode[], full = false) {
  const { byAgent, seeds } = assertComparable(episodes, full)
  return [...byAgent.values()]
    .map((row) => {
      const summary = summarize(
        row.map((r) => r.metrics),
        row.flatMap((r) => r.calls),
      )
      // Preserve the input order within each seed when summing fractional scores.
      const scoresBySeed = new Map<number, number[]>()
      for (const ep of row) {
        const scores = scoresBySeed.get(ep.settings.seed) ?? []
        scores.push(ep.metrics.score)
        scoresBySeed.set(ep.settings.seed, scores)
      }
      const seedScores = seeds.map((seed) => mean(scoresBySeed.get(seed)!))
      const tasks = byTask(row).map((item) => {
        const cases = row
          .filter((ep) => ep.settings.task === item.task)
          .sort((a, b) => a.settings.seed - b.settings.seed)
        const seedScores = cases.map((ep) => ep.metrics.score)
        return { ...item, seedScores, ci95: bootstrap(seedScores), timing: timing(cases) }
      })
      return {
        agent: row[0]!.agent,
        summary,
        seedScores,
        ci95: bootstrap(seedScores),
        tasks,
        timing: timing(row),
      }
    })
    .sort(
      (a, b) =>
        b.summary.score - a.summary.score ||
        b.summary.completion - a.summary.completion ||
        a.agent.name.localeCompare(b.agent.name, 'en'),
    )
}
export type Ranking = ReturnType<typeof rank>
export function paired(
  a: Pick<Ranking[number], 'seedScores'>,
  b: Pick<Ranking[number], 'seedScores'>,
) {
  if (a.seedScores.length !== b.seedScores.length) throw new Error('Unequal seed counts')
  const deltas = a.seedScores.map((s, i) => s - b.seedScores[i]!)
  return { difference: round(mean(deltas)), ci95: bootstrap(deltas) }
}
