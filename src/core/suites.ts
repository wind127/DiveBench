import { z } from 'zod'
import { type Environment, type AgentInfo, DEFAULT_ENV, type Settings } from './spec'

export const SUITE = z.enum(['reference', 'realtime', 'extended', 'json', 'stream'])
export type SuiteId = z.infer<typeof SUITE>
type Plan = { seeds: number[]; pace: Settings['pace']; env: Environment }
// Precomputed so the offline browser verifier and Node use the same fixed seed pool.
// tests/suites.test.ts independently regenerates the complete list from SHA-256.
const pool = [
  396, 817, 3756, 5626, 3259, 9638, 2204, 8118, 4088, 4705, 6400, 2153, 5914, 1753, 5761, 1365,
  2420, 6143, 8359, 9906,
]
const timed: Environment = { ...DEFAULT_ENV, clock: 'wall', delayMs: 0 }

export const suites: Record<SuiteId, Plan> = {
  realtime: { seeds: pool.slice(0, 12), pace: 'standard', env: timed },
  json: { seeds: pool.slice(0, 12), pace: 'standard', env: timed },
  stream: { seeds: pool.slice(0, 6), pace: 'standard', env: timed },
  extended: { seeds: pool.slice(0, 6), pace: 'extended', env: timed },
  reference: { seeds: pool.slice(), pace: 'standard', env: DEFAULT_ENV },
}
export function getSuite(name: string) {
  if (!SUITE.safeParse(name).success)
    throw new Error('Expected a suite of ' + SUITE.options.join(', '))
  return suites[name as SuiteId]
}

export function checkAgentKind(name: string, agent: AgentInfo) {
  if (agent.view) throw new Error('Use a custom comparison for transformed frames')
  const allowed: Record<SuiteId, string[]> = {
    reference: ['vision'],
    realtime: ['http', 'openai', 'chat'],
    extended: ['http', 'openai', 'chat'],
    json: ['chat'],
    stream: ['stream'],
  }
  const kinds = allowed[SUITE.parse(name)]
  if (!kinds.includes(agent.kind))
    throw new Error(
      name +
        ' expects ' +
        kinds.join(' or ') +
        ' agents. Select a matching controller with --agents and --config or use a custom run.',
    )
}

/** Inputs without labels predate named suites or come from a custom collection. */
export function commonSuite(
  sources: { suite?: SuiteId }[],
  requested?: string,
): SuiteId | undefined {
  const expected = requested !== undefined ? SUITE.parse(requested) : undefined
  const labels = new Set(sources.map((s) => s.suite))
  if (!expected && labels.size > 1)
    throw new Error('Different or missing suite labels. Compare a single condition at a time.')
  if (expected && sources.some((s) => s.suite && s.suite !== expected))
    throw new Error('Evidence declares a different suite from ' + expected)
  return expected ?? sources[0]?.suite
}
