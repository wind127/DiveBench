import { assertComparable, identical, type Episode } from './record'
import { bootstrap, mean, round, summarize } from './metrics'
import { DEFAULT_ENV, TASK_INFO, VERSION } from './spec'

export const DELAYS = [0, 80, 120, 160, 200, 240, 320, 400, 480, 600, 800]
export const POLICIES = ['Vector', 'Pixel'] as const

/** Each point has its own score cohort. This experiment never pools unlike delays. */
export function reduceDelay(episodes: Episode[], delayMs: number, seeds: number[]) {
  const { byAgent, seeds: actual } = assertComparable(episodes)
  if (
    byAgent.size !== 2 ||
    !POLICIES.every((n) => byAgent.has(n)) ||
    !identical(
      [...seeds].sort((a, b) => a - b),
      actual,
    ) ||
    !identical(episodes[0]!.env, { ...DEFAULT_ENV, delayMs }) ||
    episodes.some(
      (e) =>
        e.settings.task !== 'tracking' ||
        e.settings.pace !== 'standard' ||
        e.agent.kind !== 'vision' ||
        e.agent.version !== '1.0.0',
    )
  )
    throw new Error('Unmatched latency experiment')
  const policies = POLICIES.map((name) => {
    const group = byAgent
      .get(name)!
      .slice()
      .sort((a, b) => a.settings.seed - b.settings.seed)
    const stats = summarize(group.map((e) => e.metrics))
    const rates = group.map((e) => e.metrics.correct / TASK_INFO.tracking.steps)
    const { completed, correct, count, attempts, completion, accuracy, responseP50 } = stats
    return {
      name,
      completed,
      correct,
      count,
      attempts,
      completion,
      accuracy,
      responseP50,
      rates,
      targets: count * TASK_INFO.tracking.steps,
      hitRate: round(mean(rates), 6),
      ci95: bootstrap(rates),
    }
  })
  const differences = policies[0]!.rates.map((v, i) => v - policies[1]!.rates[i]!)
  return {
    delayMs,
    policies: policies.map(({ rates, ...values }) => values),
    paired: { difference: round(mean(differences), 6), ci95: bootstrap(differences) },
  }
}
export type DelayPoint = ReturnType<typeof reduceDelay> & { sha256: string }
export type Study = { protocol: typeof VERSION; seeds: number[]; points: DelayPoint[] }
