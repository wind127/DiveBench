import { bootstrap, mean, round } from './metrics'
import { checkSuite, type Episode } from './record'
import { type AgentInfo, TASKS, type Task } from './spec'
import { getSuite } from './suites'

export const CONDITIONS = {
  decoder: ['realtime', 'json'],
  pace: ['extended', 'realtime'],
} as const
export type Contrast = keyof typeof CONDITIONS
export const OUTCOMES = ['gain', 'loss', 'both', 'neither'] as const
export type Outcome = (typeof OUTCOMES)[number]
export type MatchedCase = { seed: number; task: Task; a: Episode; b: Episode; outcome: Outcome }

/** A shared display name alone cannot establish the intended experimental contrast. */
export function matchedModel(contrast: Contrast, left: AgentInfo, right: AgentInfo) {
  return (
    left.kind === 'chat' &&
    right.kind === 'chat' &&
    !left.view &&
    !right.view &&
    left.name === right.name &&
    left.version === right.version + (contrast === 'decoder' ? '-schema1' : '')
  )
}

/** Compare a single model only on the intersection of two verified release plans.
 * Keep the episodes in their respective suites. Never pool across conditions.
 */
export function compareConditions(
  contrast: Contrast,
  name: string,
  groupA: Episode[],
  groupB: Episode[],
) {
  const [a, b] = CONDITIONS[contrast]
  checkSuite(a, groupA)
  checkSuite(b, groupB)
  const seeds = getSuite(a).seeds
  function byCase(episodes: Episode[]) {
    const rows = episodes.filter((ep) => ep.agent.name === name)
    const agent = rows[0]?.agent
    if (!agent || agent.kind !== 'chat') throw new Error('No matching vision model')
    return {
      agent,
      items: new Map(rows.map((ep) => [ep.settings.seed + '-' + ep.settings.task, ep])),
    }
  }
  const left = byCase(groupA),
    right = byCase(groupB)
  if (!matchedModel(contrast, left.agent, right.agent)) throw new Error('Mismatched model versions')
  const cases = seeds.map((seed) =>
    TASKS.map((task): MatchedCase => {
      const key = seed + '-' + task
      const a = left.items.get(key),
        b = right.items.get(key)
      if (!a || !b) throw new Error('Missing paired episode')
      const outcome = a.metrics.success
        ? b.metrics.success
          ? 'both'
          : 'gain'
        : b.metrics.success
          ? 'loss'
          : 'neither'
      return { seed, task, a, b, outcome }
    }),
  )
  const flat = cases.flat()
  const counts = {
    gain: flat.filter((c) => c.outcome === 'gain').length,
    loss: flat.filter((c) => c.outcome === 'loss').length,
    both: flat.filter((c) => c.outcome === 'both').length,
    neither: flat.filter((c) => c.outcome === 'neither').length,
  }
  function delta(difference: (c: MatchedCase) => number) {
    const block = cases.map((row) => mean(row.map(difference)))
    return { difference: round(mean(block)), ci95: bootstrap(block) }
  }
  const complete = delta(
    ({ a, b }) => 100 * (Number(a.metrics.success) - Number(b.metrics.success)),
  )
  const score = delta(({ a, b }) => a.metrics.score - b.metrics.score)
  return { name, cases, counts, total: flat.length, complete, score }
}
