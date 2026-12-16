import { canonical, type Episode } from './record'
import { expand } from './commands'
import { restore, Trial } from './engine'
import type { Call, Point } from './spec'

export type DecisionRow = {
  call: Call
  index: number
  firstEvent: number
  lastEvent: number
  landedAt: number
  points: Point[]
  hits: number
  misses: number
  changed: boolean
  cueIndex: number
  fullyDelivered: boolean
  outcome: 'hit' | 'miss' | 'neutral' | 'pending'
}

/** Join each request with the inputs it actually delivered, preserving equal-time order. */
export function decisions(ep: Episode): DecisionRow[] {
  const trial = new Trial(ep.settings)
  const rows: DecisionRow[] = []
  let cursor = 0
  for (const [index, call] of ep.calls.entries()) {
    if (!call.actions.some((a) => a.type !== 'wait')) continue
    const plan = expand(call.actions, ep.env.delayMs)
    const hits = trial.correct
    const misses = trial.attempts - hits
    let firstEvent = -1,
      lastEvent = -1,
      deliveredCount = 0
    const points: Point[] = []
    for (const step of plan.steps) {
      let delivered = false
      while (cursor < ep.events.length) {
        const { at, input } = ep.events[cursor]!
        trial.press(at, input)
        const offset = cursor++
        if (input.type === 'steer' || input.type === 'stop') continue
        if (firstEvent < 0) firstEvent = offset
        lastEvent = offset
        if ('x' in step.input) points.push({ x: step.input.x, y: step.input.y })
        delivered = true
        deliveredCount++
        break
      }
      if (!delivered) break
    }
    const hit = trial.correct - hits
    const miss = trial.attempts - trial.correct - misses
    const landedAt = lastEvent >= 0 ? ep.events[lastEvent]!.at : ep.metrics.durationMs
    if (lastEvent < 0) {
      for (const { input } of plan.steps) if ('x' in input) points.push({ x: input.x, y: input.y })
      trial.tick(landedAt)
    }
    const changed = trial.cues.some((c) => c.at > call.capturedAt && c.at <= landedAt)
    rows.push({
      call,
      index,
      firstEvent,
      lastEvent,
      points,
      landedAt,
      hits: hit,
      misses: miss,
      changed,
      cueIndex: trial.cues.length - 1,
      fullyDelivered: deliveredCount === plan.steps.length,
      outcome: lastEvent < 0 ? 'pending' : miss ? 'miss' : hit ? 'hit' : 'neutral',
    })
  }
  return rows
}

export const MIN_REPEAT = 5
export type RepeatedMiss = {
  start: number
  end: number
  length: number
  fromMs: number
  toMs: number
}

/** A diagnostic only. A series starts on its first failed input. Ignore wait-only turns.
 * A new cue, a partial batch, a successful step or a different command ends the series.
 */
export function repeatedMisses(rows: DecisionRow[]): RepeatedMiss[] {
  const series: RepeatedMiss[] = []
  let current: RepeatedMiss | undefined
  let previous = ''
  for (const [i, row] of rows.entries()) {
    if (!row.fullyDelivered || row.hits || !row.misses || row.changed) {
      current = undefined
      continue
    }
    const key = canonical(row.call.actions)
    if (!current || previous !== key || row.cueIndex !== rows[i - 1]?.cueIndex) {
      current = { start: i, end: i, length: 1, fromMs: row.landedAt, toMs: row.landedAt }
      previous = key
    } else {
      current.length++
      current.end = i
      current.toMs = row.landedAt
      if (current.length === MIN_REPEAT) series.push(current)
    }
  }
  return series
}

/** Geometry shown only in the replay. Distance to a rectangle uses the nearest
 * integer point accepted by its half-open bounds. Eligibility still depends on
 * task state, so being inside a control need not be a correct action.
 */
export function clickGeometry(t: Trial, point: Point) {
  if (t.done) return null
  if (t.settings.task === 'tracking') {
    if (t.waveHit) return null
    const target = t.target
    const distance = Math.hypot(target.x - point.x, target.y - point.y)
    return { kind: 'target' as const, radius: target.radius, distance }
  }
  if (t.settings.task === 'drag') return null
  const options = t
    .widgets()
    .filter((w) => !w.disabled)
    .map((w) => {
      const dx = Math.max(w.x - point.x, 0, point.x - (w.x + w.w - 1))
      const dy = Math.max(w.y - point.y, 0, point.y - (w.y + w.h - 1))
      return { kind: 'control' as const, label: w.label, distance: Math.hypot(dx, dy) }
    })
  return options.sort((a, b) => a.distance - b.distance)[0] ?? null
}

export function inspectFrames(ep: Episode, row: DecisionRow) {
  // Do not include the action being inspected. A click may land at capture time.
  const start = row.firstEvent < 0 ? ep.events.length : row.firstEvent
  const last = row.lastEvent < 0 ? ep.events.length : row.lastEvent
  return {
    captured: restore(ep.settings, ep.events.slice(0, start), row.call.capturedAt),
    beforeInput: restore(ep.settings, ep.events.slice(0, last), row.landedAt),
  }
}
