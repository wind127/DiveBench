import type { Episode } from './record'
import type { SuiteId } from './suites'
import { summarize } from './metrics'
import { timing } from './timing'
import { decisions, repeatedMisses } from './decisions'

type Cell = string | number | boolean | null | undefined
export function csvCell(value: Cell) {
  if (value == null) return ''
  if (typeof value !== 'string') return String(value)
  const text = /^\s*[=+@-]/.test(value) ? "'" + value : value
  return /[,"\n\r]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}

function fields(ep: Episode, suite?: SuiteId) {
  const { agent, settings, env, metrics: m } = ep
  const s = summarize([m], ep.calls)
  const { all: a, interruptions: i } = timing([ep])
  const series = repeatedMisses(decisions(ep))
  return {
    agent: agent.name,
    version: agent.version,
    task: settings.task,
    seed: settings.seed,
    clock: env.clock,
    pace: settings.pace,
    delay_ms: env.delayMs,
    interval_ms: env.intervalMs,
    success: m.success,
    reason: m.reason,
    score: m.score,
    duration_ms: m.durationMs,
    correct: m.correct,
    attempts: m.attempts,
    accuracy: m.accuracy,
    responded: m.responseMs.length,
    cues: m.cueCount,
    interruptions_answered: m.interruptMs.length,
    interruptions: m.interruptionCount,
    stale: m.stale,
    input_tokens: m.cost.inputTokens,
    output_tokens: m.cost.outputTokens,
    usd: m.cost.usd,
    decision_ms_p50: s.decisionP50,
    frame_age_ms_p50: s.frameAgeP50,
    response_ms_p50: s.responseP50,
    interrupt_ms_p50: s.interruptP50,
    actions_per_second: m.actionsPerSecond,
    captures_after_cue: a.observed,
    first_capture_ms_p50: a.firstCaptureP50,
    linked_responses: a.linked,
    prior_frame_responses: a.prior,
    to_frame_ms_mean: a.toFrameMean,
    from_frame_ms_mean: a.fromFrameMean,
    delivery_ms_mean: a.deliveryMean,
    progress: m.progress,
    protocol: ep.protocol,
    suite,
    agent_kind: agent.kind,
    view: agent.view,
    surface: env.surface,
    call_limit: env.callLimit,
    calls: s.callCount,
    decisions_returned: s.returned,
    frames: s.frameCount,
    decision_ms_p95: s.decisionP95,
    response_ms_p95: s.responseP95,
    interrupt_ms_p95: s.interruptP95,
    captures_after_interrupt: i.observed,
    interrupt_first_capture_ms_p50: i.firstCaptureP50,
    linked_interruptions: i.linked,
    prior_frame_interruptions: i.prior,
    interrupt_to_frame_ms_mean: i.toFrameMean,
    interrupt_from_frame_ms_mean: i.fromFrameMean,
    interrupt_delivery_ms_mean: i.deliveryMean,
    repeated_miss_series: env.surface === 'desktop' ? null : series.length,
    decisions_in_series:
      env.surface === 'desktop' ? null : series.reduce((n, s) => n + s.length, 0),
    longest_miss_series:
      env.surface === 'desktop' ? null : Math.max(0, ...series.map((s) => s.length)),
  }
}

export function csvReport(episodes: Episode[], suite?: SuiteId) {
  if (!episodes.length) throw new Error('Empty report')
  const lines: string[] = []
  for (const ep of episodes) {
    const row = fields(ep, suite)
    if (!lines.length) lines.push(Object.keys(row).join(','))
    lines.push(Object.values(row).map(csvCell).join(','))
  }
  return lines.join('\n')
}
