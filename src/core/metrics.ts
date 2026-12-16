import type { Trial } from './engine'
import { ROUTE_MS, WAVE_MS, stream } from './course'
import { type Call, type Cost, type Cue, type Task, type StopReason, TASKS } from './spec'

export function round(n: number, places = 3) {
  const multiplier = 10 ** places
  return Math.round(n * multiplier) / multiplier
}
export function quantile(values: readonly number[], q: number): number | null {
  if (!values.length) return null
  const sorted = values.slice().sort((a, b) => a - b)
  const ix = (sorted.length - 1) * q
  const base = Math.floor(ix)
  return round(sorted[base]! + (sorted[Math.ceil(ix)]! - sorted[base]!) * (ix - base))
}
export function mean(values: readonly number[]) {
  return values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : 0
}
export function sumCost(costs: readonly Cost[], known = true): Cost {
  return {
    inputTokens: costs.reduce((n, c) => n + c.inputTokens, 0),
    outputTokens: costs.reduce((n, c) => n + c.outputTokens, 0),
    usd:
      !known || costs.some((c) => c.usd === null)
        ? null
        : round(
            costs.reduce((n, c) => n + c.usd!, 0),
            9,
          ),
  }
}
export const isInterruption = (c: Cue) =>
  c.kind === 'popup' || c.kind === 'switch' || c.kind === 'operator'
const times = (cues: readonly Cue[]) =>
  cues.flatMap((c) => (c.response === null ? [] : [c.response]))
const ratio = (n: number, d: number) => (d ? n / d : 0)
const responseCredit = (v: number[], expected: number, window: number) =>
  ratio(
    v.reduce((n, ms) => n + Math.max(0, 1 - ms / window), 0),
    expected,
  )

export type Metrics = {
  success: boolean
  reason: StopReason
  score: number
  durationMs: number
  correct: number
  attempts: number
  accuracy: number
  progress: number
  cueCount: number
  responseMs: number[]
  interruptionCount: number
  interruptMs: number[]
  stale: number
  actionsPerSecond: number
  cost: Cost
}

export function measure(trial: Trial, calls: readonly Call[], knownCost = true): Metrics {
  if (!trial.reason) throw new Error('Cannot score an unfinished task')
  const task = trial.settings.task
  const manual = trial.cues.filter((c) => c.kind === 'operator').length
  const interruptionCount = (task === 'popup' ? 1 : task === 'redirect' ? 2 : 0) + manual
  const cueCount = task === 'tracking' ? 5 : 1 + interruptionCount
  const interruptMs = times(trial.cues.filter(isInterruption))
  const responseMs = times(trial.cues)
  const progress = trial.progress / trial.needed
  const accuracy = ratio(trial.correct, trial.attempts)
  const lastGate =
    task === 'tracking'
      ? WAVE_MS * 4 * trial.scale
      : task === 'redirect'
        ? ROUTE_MS * 2 * trial.scale
        : task === 'popup'
          ? trial.course.popupAt
          : 0
  const speed = trial.success
    ? Math.min(1, (trial.limit - trial.now) / (trial.limit - lastGate))
    : 0
  const response = responseCredit(responseMs, cueCount, 1500 * trial.scale)
  const interruption = responseCredit(interruptMs, interruptionCount, 1500 * trial.scale)
  const score =
    50 * Number(trial.success) +
    15 * progress +
    10 * accuracy * progress +
    10 * speed +
    (interruptionCount ? 10 * response + 5 * interruption : 15 * response)
  return {
    success: trial.success,
    reason: trial.reason,
    score: round(score),
    durationMs: trial.now,
    correct: trial.correct,
    attempts: trial.attempts,
    accuracy: round(accuracy, 6),
    progress: round(progress, 6),
    cueCount,
    responseMs,
    interruptionCount,
    interruptMs,
    stale: trial.cues.reduce((n, c) => n + c.stale, 0),
    actionsPerSecond: round(ratio(1000 * trial.correct, trial.now)),
    cost: sumCost(
      calls.map((c) => c.usage),
      knownCost,
    ),
  }
}
export function summarize(metrics: readonly Metrics[], calls: readonly Call[] = []) {
  const correct = metrics.reduce((s, m) => s + m.correct, 0)
  const attempts = metrics.reduce((s, m) => s + m.attempts, 0)
  const durationMs = metrics.reduce((s, m) => s + m.durationMs, 0)
  const responses = metrics.flatMap((m) => m.responseMs)
  const interruptions = metrics.flatMap((m) => m.interruptMs)
  const successes = metrics.filter((m) => m.success)
  const reasons: Partial<Record<StopReason, number>> = {}
  for (const m of metrics) reasons[m.reason] = (reasons[m.reason] ?? 0) + 1
  const returned = calls
    .filter((c) => c.actions.length > 0)
    .map((c) => c.returnedAt - (c.frames?.[0] ?? c.capturedAt))
  const frameCount = calls.reduce((sum, c) => sum + (c.frames?.length ?? 1), 0)
  const frameAges = calls
    .filter((c) => c.actions.length > 0)
    .map((c) => c.returnedAt - c.capturedAt)
  const cueCount = metrics.reduce((s, m) => s + m.cueCount, 0)
  const interruptionCount = metrics.reduce((s, m) => s + m.interruptionCount, 0)
  const cost = sumCost(
    metrics.map((m) => m.cost),
    metrics.length !== 0,
  )
  return {
    count: metrics.length,
    completed: successes.length,
    completion: round(ratio(successes.length, metrics.length), 6),
    score: round(mean(metrics.map((m) => m.score))),
    correct,
    attempts,
    accuracy: round(ratio(correct, attempts), 6),
    responseP50: quantile(responses, 0.5),
    responseP95: quantile(responses, 0.95),
    responded: responses.length,
    cueCount,
    interruptP50: quantile(interruptions, 0.5),
    interruptP95: quantile(interruptions, 0.95),
    interrupted: interruptions.length,
    interruptionCount,
    stale: metrics.reduce((s, m) => s + m.stale, 0),
    completionP50: quantile(
      successes.map((m) => m.durationMs),
      0.5,
    ),
    actionsPerSecond: round(ratio(1000 * correct, durationMs)),
    decisionP50: quantile(returned, 0.5),
    decisionP95: quantile(returned, 0.95),
    returned: returned.length,
    callCount: calls.length,
    frameCount,
    frameAgeP50: quantile(frameAges, 0.5),
    durationMs,
    cost,
    reasons,
    usdPerSuccess:
      cost.usd === null || !successes.length ? null : round(cost.usd / successes.length, 9),
  }
}
export type Summary = ReturnType<typeof summarize>
export type CaseResult = { settings: { task: Task; seed: number }; metrics: Metrics; calls: Call[] }
export function byTask(trials: readonly CaseResult[]) {
  return TASKS.flatMap((task) => {
    const cases = trials.filter((t) => t.settings.task === task)
    return cases.length
      ? [
          {
            task,
            ...summarize(
              cases.map((c) => c.metrics),
              cases.flatMap((c) => c.calls),
            ),
          },
        ]
      : []
  })
}

/** Resample seeds as blocks, preserving cross-task dependence and pairing. */
export function bootstrap(values: readonly number[], draws = 4000) {
  if (values.length < 2) return null
  const rand = stream(0x5eeda11)
  const samples = Array.from({ length: draws }, () => {
    let sum = 0
    for (let i = 0; i < values.length; i++) sum += values[Math.floor(rand() * values.length)]!
    return sum / values.length
  })
  return [quantile(samples, 0.025)!, quantile(samples, 0.975)!] as const
}
