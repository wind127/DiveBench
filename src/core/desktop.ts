import { targetAt, WAVE_MS } from './course'
import { restore } from './engine'
import { bootstrap, mean, quantile, round } from './metrics'
import { type Episode, identical, rank } from './record'
import { DEFAULT_ENV, type Settings, TASKS } from './spec'

// Derived independently of the ranked suites and checked against SHA-256 by experiments/desktop.ts.
export const DESKTOP_SEEDS = [4816, 9945, 7126, 1481, 2268, 2792]
export const DESKTOP_POLICIES = ['Playwright Vector', 'Playwright Pixel'] as const
/** The desktop study is self-reported. The fixed selection always uses standard pace. */
export function desktopCases(seed: number, pace: Settings['pace'], study: boolean): Settings[] {
  return (study ? DESKTOP_SEEDS : [seed]).flatMap((s) =>
    TASKS.map((task) => ({ seed: s, task, pace: study ? ('standard' as const) : pace })),
  )
}
export type Landing = {
  at: number
  dx: number
  dy: number
  radius: number
  distance: number
  hit: boolean
}

/** First scored pointer attempt in each wave. Keep missing waves in the denominator. */
export function firstLandings(episode: Episode) {
  if (episode.settings.task !== 'tracking') throw new Error('Expected a tracking episode')
  const trial = restore(episode.settings, episode.events, episode.metrics.durationMs)
  const landings = Array<Landing | null>(5).fill(null)
  for (const event of trial.log) {
    if (!event.point || (event.kind !== 'hit' && event.kind !== 'miss')) continue
    const at = event.at
    const wave = Math.floor(at / (WAVE_MS * trial.scale))
    if (landings[wave]) continue
    const { x, y, radius } = targetAt(trial.course, trial.settings, at)
    const dx = event.point.x - x,
      dy = event.point.y - y
    landings[wave] = { at, dx, dy, radius, distance: Math.hypot(dx, dy), hit: event.kind === 'hit' }
  }
  return landings
}

export function desktopStudy(episodes: Episode[]) {
  const env = { ...DEFAULT_ENV, clock: 'wall', delayMs: 0, surface: 'desktop' }
  const expected = DESKTOP_SEEDS.flatMap((seed, i) =>
    (i % 2 === 0 ? [...DESKTOP_POLICIES].reverse() : DESKTOP_POLICIES).flatMap((name) =>
      TASKS.map((task) => ({
        name,
        kind: 'desktop',
        version: 'self-reported',
        settings: { task, seed, pace: 'standard' },
      })),
    ),
  )
  if (
    !episodes.every((e) => identical(e.env, env) && !e.agent.view) ||
    !identical(
      episodes.map((e) => ({ ...e.agent, settings: e.settings })),
      expected,
    )
  )
    throw new Error('Desktop study metadata or run order mismatch')
  const results = rank(episodes, true)
  const policies = DESKTOP_POLICIES.map((name) => {
    const row = results.find((r) => r.agent.name === name)!
    const tracking = row.tasks.find((task) => task.task === 'tracking')!
    const runs = DESKTOP_SEEDS.map((seed) => {
      const episode = episodes.find(
        (e) => e.agent.name === name && e.settings.seed === seed && e.settings.task === 'tracking',
      )!
      const landings = firstLandings(episode)
      return {
        seed,
        landings,
        first: landings.filter((p) => p?.hit).length,
        hits: episode.metrics.correct,
      }
    })
    const points = runs.flatMap((run) => run.landings.flatMap((p) => (p ? [p] : [])))
    const summary = {
      name,
      score: row.summary.score,
      completed: row.summary.completed,
      count: row.summary.count,
      targets: 5 * runs.length,
      hits: tracking.correct,
      attempts: tracking.attempts,
      firstHits: points.filter((p) => p.hit).length,
      observed: points.length,
      medianPx: quantile(
        points.map((p) => p.distance),
        0.5,
      ),
    }
    return { summary, runs }
  })
  const paired = (key: 'first' | 'hits') => {
    const delta = policies[0]!.runs.map((u, i) => (u[key] - policies[1]!.runs[i]![key]) / 5)
    return { difference: round(mean(delta)), ci95: bootstrap(delta) }
  }
  const summary = {
    policies: policies.map((p) => p.summary),
    first: paired('first'),
    hits: paired('hits'),
  }
  return { summary, policies }
}
