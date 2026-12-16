import { ROUTE_MS } from './course'
import { decisions } from './decisions'
import { inside, restore, Trial } from './engine'
import { bootstrap, mean, quantile, round } from './metrics'
import { type Episode, identical } from './record'
import { DEFAULT_ENV, type Team, TEAMS, VERSION } from './spec'

export const OFFSETS = [40, 120, 200, 280]
export const READERS = ['First frame', 'Latest frame'] as const
export const interruptEnv = { ...DEFAULT_ENV, clock: 'wall' as const, delayMs: 0 }
export const revisedTeam = (team: Team, seed: number) =>
  TEAMS[(TEAMS.indexOf(team) + 1 + (seed % (TEAMS.length - 1))) % TEAMS.length]!

/** Isolate the operator cue. Later scheduled switches cannot convert a missed change into a hit. */
export function handoff(ep: Episode) {
  const { events } = ep
  const position = events.findIndex((e) => e.input.type === 'steer')
  const change = events[position]
  if (
    ep.settings.task !== 'redirect' ||
    ep.settings.pace !== 'standard' ||
    !change ||
    change.input.type !== 'steer' ||
    change.at >= ROUTE_MS ||
    events.some((e, i) => i > position && e.input.type === 'steer')
  )
    throw new Error('Expected one change before the first scheduled switch')
  const state = new Trial(ep.settings)
  const from = state.route,
    to = change.input.team
  if (to !== revisedTeam(from, ep.settings.seed)) throw new Error('Unexpected new destination')
  const t = restore(ep.settings, events, ep.metrics.durationMs)
  const cue = t.cues.find((c) => c.kind === 'operator')
  if (!cue) throw new Error('Missing operator cue')
  const index = events.findIndex(
    (e, i) => i > position && e.at < ROUTE_MS && e.input.type === 'click',
  )
  const first = events[index]
  const click = first?.input
  const target =
    click?.type === 'click' ? state.widgets().find((w) => inside(w, click))?.label : undefined
  const result =
    index < 0
      ? ('none' as const)
      : target === to
        ? ('current' as const)
        : target === from
          ? ('previous' as const)
          : ('other' as const)
  const row =
    index < 0
      ? undefined
      : decisions(ep).find((row) => row.firstEvent <= index && row.lastEvent >= index)
  const frameMs = row?.call.capturedAt ?? null
  const frames = ep.calls
    .flatMap((c) => c.frames ?? [])
    .filter((ms) => ms < ROUTE_MS && ms <= (first?.at ?? ROUTE_MS))
  const firstTurn = ep.calls[0]
  return {
    seed: ep.settings.seed,
    name: ep.agent.name,
    from,
    to,
    at: change.at,
    frames,
    frameMs,
    clickMs: first?.at ?? null,
    result,
    stale: cue.stale,
    responseMs: cue.response,
    inFlight: !!firstTurn && firstTurn.frames![0]! <= change.at && change.at < firstTurn.returnedAt,
  }
}
export type Handoff = ReturnType<typeof handoff>

/** Steered episodes are deliberately ineligible for rank(). Compare only the matched intervention here. */
export function reduceInterrupt(episodes: Episode[], offset: number, seeds: number[]) {
  if (
    !OFFSETS.includes(offset) ||
    !seeds.length ||
    new Set(seeds).size !== seeds.length ||
    episodes.length !== seeds.length * READERS.length
  )
    throw new Error('Invalid intervention grid')
  const readers = READERS.map((name) => {
    const cases = seeds.map((seed) => {
      const ep = episodes.find((e) => e.agent.name === name && e.settings.seed === seed)
      if (
        !ep ||
        !identical(ep.env, interruptEnv) ||
        ep.agent.kind !== 'stream' ||
        ep.agent.version !== 'pixel-240ms' ||
        ep.events.some(
          (e) => e.input.type === 'stop' && ['lost_focus', 'cancelled'].includes(e.input.reason),
        )
      )
        throw new Error('Unmatched streaming conditions')
      const outcome = handoff(ep)
      if (outcome.at < offset) throw new Error('Intervention arrived before its requested time')
      return outcome
    })
    const latencies = cases.flatMap((c) => (c.responseMs === null ? [] : [c.responseMs]))
    return {
      name,
      cases,
      count: cases.length,
      current: cases.filter((c) => c.result === 'current').length,
      previous: cases.filter((c) => c.result === 'previous').length,
      other: cases.filter((c) => c.result === 'other').length,
      missing: cases.filter((c) => c.result === 'none').length,
      inFlight: cases.filter((c) => c.inFlight).length,
      answered: latencies.length,
      atP50: quantile(
        cases.map((c) => c.at),
        0.5,
      ),
      responseP50: quantile(latencies, 0.5),
    }
  })
  const delta = seeds.map(
    (_, i) =>
      Number(readers[1]!.cases[i]!.result === 'current') -
      Number(readers[0]!.cases[i]!.result === 'current'),
  )
  return {
    offset,
    readers: readers.map(({ cases, ...summary }) => summary),
    difference: round(mean(delta), 6),
    ci95: bootstrap(delta),
  }
}
export type InterruptPoint = ReturnType<typeof reduceInterrupt> & { sha256: string }
export type InterruptStudy = { protocol: typeof VERSION; seeds: number[]; points: InterruptPoint[] }
