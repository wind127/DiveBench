import test from 'node:test'
import assert from 'node:assert/strict'
import { center, Trial } from '../src/core/engine'
import { record, verifyEpisode } from '../src/core/record'
import { attribution, timing } from '../src/core/timing'
import { DEFAULT_ENV, FREE, type Call, type Task, type Command } from '../src/core/spec'
import { expand } from '../src/core/commands'
const make = (task: Task) => new Trial({ task, seed: 17, pace: 'standard' })
const env = { ...DEFAULT_ENV, clock: 'wall' as const, delayMs: 20 }
const call = (
  capturedAt: number,
  returnedAt: number,
  actions: Command[],
  frames?: number[],
): Call => ({ capturedAt, returnedAt, actions, usage: FREE, ...(frames ? { frames } : {}) })
function apply(t: Trial, c: Call) {
  for (const step of expand(c.actions, env.delayMs).steps)
    t.press(c.returnedAt + step.offset, step.input)
}
function evidence(t: Trial, calls: Call[]) {
  t.tick(t.limit)
  const ep = record(
    t,
    { name: 'Timing fixture', version: '1', kind: calls[0]?.frames ? 'stream' : 'vision' },
    env,
    calls,
  )
  verifyEpisode(ep)
  return ep
}
test('frame age starts at the selected frame and includes only delivery after the validated reply', () => {
  const t = make('drag')
  const a = t.widgets()[0]!
  const b = t.widgets().find((w) => w.role === 'folder' && w.label === a.label)!
  const c = call(
    180,
    310,
    [{ type: 'drag', path: [center(a), center(b)], durationMs: 250 }],
    [10, 95, 180, 260],
  )
  apply(t, c)
  const ep = evidence(t, [c])
  const s = timing([ep]).all
  assert.equal(s.firstCaptureP50, 10)
  assert.equal(s.toFrameMean, 180)
  assert.equal(s.fromFrameMean, 130)
  assert.equal(s.deliveryMean, 270)
  assert.equal(s.linkedResponseMean, 580)
  assert.equal(s.linked, 1)
})
test('a correct guess from before a dialogue appeared is kept out of the response decomposition', () => {
  const t = make('popup')
  const at = t.course.popupAt
  t.tick(at)
  const p = center(t.widgets().find((w) => w.label === t.course.dialog)!)
  const c = call(at - 150, at - 5, [{ type: 'click', ...p }])
  apply(t, c)
  const ep = evidence(t, [c])
  const stats = timing([ep]).interruptions
  assert.equal(stats.expected, 1)
  assert.equal(stats.answered, 1)
  assert.equal(stats.prior, 1)
  assert.equal(stats.observed, 0)
  assert.equal(stats.linkedResponseMean, null)
  assert.equal(attribution(ep)[1]!.response, 15)
})
test('capture at a scheduled switch belongs to the new cue, including unanswered cues', () => {
  const t = make('redirect')
  t.tick(3000)
  const p = center(t.widgets().find((w) => w.label === t.route)!)
  const c = call(3000, 3100, [
    { type: 'click', ...p },
    { type: 'click', ...p },
  ])
  apply(t, c)
  const ep = evidence(t, [c])
  assert.deepEqual(
    attribution(ep).map((a) => a.firstCapture),
    [null, 0, null],
  )
  assert.deepEqual(attribution(ep)[1]!.parts, [0, 100, 20])
  const s = timing([ep])
  assert.equal(s.interruptions.linked, 1)
  assert.equal(s.interruptions.expected, 2)
  assert.equal(s.all.expected, 3)
})
test('a manual controller has responses without attributed camera or inference times', () => {
  const t = make('menu')
  const target = t.widgets().find((w) => w.label === t.course.path[0])!
  t.press(414, { type: 'click', ...center(target) })
  t.tick(t.limit)
  const ep = record(
    t,
    { name: 'Person', version: '1', kind: 'human' },
    { ...env, surface: 'desktop', delayMs: 0 },
  )
  verifyEpisode(ep)
  const s = timing([ep]).all
  assert.equal(s.desktop, 1)
  assert.equal(s.linked, 0)
  assert.equal(s.answered, 1)
  assert.equal(s.observed, 0)
  assert.equal(s.firstCaptureP50, null)
})
