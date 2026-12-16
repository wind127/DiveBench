import type { Episode } from './record'
import { assertComparable, identical } from './record'
import { bootstrap, mean, round } from './metrics'
import { DEFAULT_ENV, VERSION } from './spec'
import { MASK_ID } from '../agents/mask'

export const MODELS = [
  { key: 'owl', name: 'GUI-Owl 1.5 2B' },
  { key: 'venus', name: 'UI-Venus 1.5 2B' },
  { key: 'qwen', name: 'Qwen3-VL 2B' },
] as const
export type Model = (typeof MODELS)[number]
export const menuEnv = { ...DEFAULT_ENV, clock: 'wall' as const, delayMs: 0 }
export function clickLocations(ep: Episode) {
  return ep.events.flatMap((e) =>
    e.input.type === 'click' ? [{ at: e.at, x: e.input.x, y: e.input.y }] : [],
  )
}

export function reduceMenu(episodes: Episode[], model: Model, seeds: number[]) {
  const { byAgent, seeds: actual } = assertComparable(episodes)
  if (
    !identical(
      [...seeds].sort((a, b) => a - b),
      actual,
    ) ||
    byAgent.size !== 2 ||
    !identical(episodes[0]!.env, menuEnv) ||
    episodes.some(
      (e) =>
        e.settings.task !== 'menu' ||
        e.settings.pace !== 'standard' ||
        e.agent.kind !== 'chat' ||
        e.agent.version !== 'Q4_K_M-Q8_0-schema1',
    )
  )
    throw new Error('Unmatched menu experiment')
  const groups = [false, true].map((masked) => {
    const name = model.name + (masked ? ' masked' : ' full')
    const cases = byAgent
      .get(name)
      ?.slice()
      .sort((a, b) => a.settings.seed - b.settings.seed)
    if (!cases || cases.some((ep) => ep.agent.view !== (masked ? MASK_ID : undefined)))
      throw new Error('Missing view information')
    const clicks = cases.flatMap(clickLocations)
    const flags = cases.map((ep) => Number(ep.metrics.success))
    const roots = cases.map((ep) => Number(ep.metrics.correct > 0))
    const header = clicks.filter((p) => p.y < 56).length
    const firstHeader = cases.filter((ep) => (clickLocations(ep)[0]?.y ?? Infinity) < 56).length
    return {
      name,
      masked,
      flags,
      roots,
      count: cases.length,
      completed: flags.reduce((s, v) => s + v, 0),
      opened: roots.reduce((s, v) => s + v, 0),
      clicks: clicks.length,
      header,
      firstHeader,
      errors: cases.filter((e) => e.metrics.reason === 'agent_error').length,
    }
  })
  const paired = (key: 'flags' | 'roots') => {
    const delta = groups[1]![key].map((n, i) => n - groups[0]![key][i]!)
    return { difference: round(mean(delta), 6), ci95: bootstrap(delta) }
  }
  return {
    model,
    conditions: groups.map(({ flags, roots, ...g }) => g),
    completion: paired('flags'),
    opening: paired('roots'),
  }
}
export type MenuPoint = ReturnType<typeof reduceMenu> & { sha256: string }
export type MenuStudy = { protocol: typeof VERSION; seeds: number[]; points: MenuPoint[] }
