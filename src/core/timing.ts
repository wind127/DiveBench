import type { Episode } from './record'
import type { Call, Cue } from './spec'
import { Trial } from './engine'
import { expand } from './commands'
import { isInterruption, mean, quantile, round } from './metrics'

/** Match operation order, including actions at the same timestamp and multi-step drags. */
function* inputSources(ep: Episode) {
  for (const call of ep.calls) {
    const { steps } = expand(call.actions, ep.env.delayMs)
    for (let i = 0; i < steps.length; i++) yield call
  }
}

type Attribution = {
  interrupted: boolean
  firstCapture: number | null
  response: number | null
  source: 'linked' | 'prior' | 'desktop' | 'unanswered'
  parts?: [number, number, number]
}

/** Attribution uses only host timestamps. It makes no claim about attention inside a model. */
export function attribution(ep: Episode): Attribution[] {
  const trial = new Trial(ep.settings)
  const inputs = inputSources(ep)
  const basis = new Map<Cue, Call>()
  for (const e of ep.events) {
    const before = trial.correct
    const call =
      e.input.type === 'steer' || e.input.type === 'stop' ? undefined : inputs.next().value
    trial.press(e.at, e.input)
    if (call && before < trial.correct && !basis.has(trial.latest)) basis.set(trial.latest, call)
  }
  trial.tick(ep.metrics.durationMs)
  const captures = ep.calls.flatMap((c) => c.frames ?? [c.capturedAt])
  let cursor = 0
  return trial.cues.map((cue, i) => {
    const { at, response } = cue
    const until = trial.cues[i + 1]?.at ?? Infinity
    while (cursor < captures.length && captures[cursor]! < at) cursor++
    const first = captures[cursor]
    const firstCapture = first !== undefined && first < until ? first - at : null
    const base = { interrupted: isInterruption(cue), response, firstCapture }
    if (response === null) return { ...base, source: 'unanswered' }
    const call = basis.get(cue)
    if (!call) {
      if (ep.env.surface !== 'desktop')
        throw new Error('Missing source decision for a credited response')
      return { ...base, source: 'desktop' }
    }
    if (call.capturedAt < at) return { ...base, source: 'prior' }
    const frame = call.capturedAt - at
    const decision = call.returnedAt - call.capturedAt
    const delivery = at + response - call.returnedAt
    if (delivery < 0 || frame + decision + delivery !== response)
      throw new Error('Invalid response attribution')
    return { ...base, source: 'linked', parts: [frame, decision, delivery] }
  })
}

function aggregate(samples: Attribution[], expected: number) {
  const lag = samples.flatMap((s) => (s.firstCapture === null ? [] : [s.firstCapture]))
  const parts = samples.flatMap((s) => (s.parts ? [s.parts] : []))
  const average = (fn: (t: [number, number, number]) => number) =>
    parts.length ? round(mean(parts.map(fn))) : null
  return {
    expected,
    observed: lag.length,
    firstCaptureP50: quantile(lag, 0.5),
    firstCaptureP95: quantile(lag, 0.95),
    answered: samples.filter((s) => s.response !== null).length,
    linked: parts.length,
    prior: samples.filter((s) => s.source === 'prior').length,
    desktop: samples.filter((s) => s.source === 'desktop').length,
    toFrameMean: average((a) => a[0]),
    fromFrameMean: average((a) => a[1]),
    deliveryMean: average((a) => a[2]),
    linkedResponseMean: average(([a, b, c]) => a + b + c),
  }
}
export function timing(episodes: Episode[]) {
  const samples = episodes.flatMap(attribution)
  return {
    all: aggregate(
      samples,
      episodes.reduce((n, e) => n + e.metrics.cueCount, 0),
    ),
    interruptions: aggregate(
      samples.filter((s) => s.interrupted),
      episodes.reduce((n, e) => n + e.metrics.interruptionCount, 0),
    ),
  }
}
export type Timing = ReturnType<typeof timing>
