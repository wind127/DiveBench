import test from 'node:test'
import assert from 'node:assert/strict'
import { clickGeometry, decisions, inspectFrames } from '../src/core/decisions'
import { Trial } from '../src/core/engine'
import { Session } from '../src/core/runner'
import { type Task, DEFAULT_ENV } from '../src/core/spec'
import { createPilot, trainReader } from '../src/agents/vision'
import { makeSensor } from '../src/render/sensor'
import { nodeSurface } from '../node/surface'

const reader = trainReader(nodeSurface)
function run(task: Task, delay = 200) {
  return new Session({
    env: { ...DEFAULT_ENV, delayMs: delay },
    agent: createPilot('pixel', reader, delay),
    sensor: makeSensor(nodeSurface),
    settings: { task, seed: 42, pace: 'standard' },
  }).run()
}
test('the inspector shows the target at capture and just before the stale click', async () => {
  const ep = await run('tracking')
  const rows = decisions(ep)
  const miss = rows.find((r) => r.outcome === 'miss')!
  const { captured, beforeInput } = inspectFrames(ep, miss)
  assert.equal(beforeInput.now - captured.now, 200)
  assert.notDeepEqual(captured.target, beforeInput.target)
  const click = miss.points[0]!
  assert.ok(Math.hypot(captured.target.x - click.x, captured.target.y - click.y) < 3)
  const observed = clickGeometry(captured, click),
    delivered = clickGeometry(beforeInput, click)
  assert.ok(observed?.kind === 'target' && observed.distance <= observed.radius)
  assert.ok(delivered?.kind === 'target' && delivered.distance > delivered.radius)
  assert.equal(
    rows.reduce((s, r) => s + r.misses, 0),
    ep.metrics.attempts - ep.metrics.correct,
  )
})
test('control distances respect disabled states and the first excluded pixel', () => {
  const t = new Trial({ task: 'popup', pace: 'extended', seed: 817 })
  t.press(1950, { type: 'click', x: 357, y: 368 })
  const p = { x: 659, y: 346 }
  assert.equal(clickGeometry(t, p), null)
  t.tick(8225)
  assert.equal(clickGeometry(t, p)?.distance, 0)
  t.press(10558, { type: 'click', ...p })
  assert.deepEqual(clickGeometry(t, p), { kind: 'control', label: 'Save copy', distance: 2 })
  assert.equal(clickGeometry(t, { x: 685, y: 348 })?.distance, 0)
  assert.equal(clickGeometry(t, { x: 686, y: 348 })?.distance, 1)
  assert.equal(clickGeometry(t, { x: 685, y: 400 })?.distance, 1)
})

test('zero-lag snapshots exclude the input under inspection', async () => {
  const ep = await run('menu', 0)
  const rows = decisions(ep)
  assert.equal(rows.length, 3)
  const { captured, beforeInput } = inspectFrames(ep, rows[2]!)
  assert.equal(captured.menuLevel, 2)
  assert.equal(beforeInput.menuLevel, 2)
  assert.equal(captured.done, false)
})
test('drag inspector preserves the held state immediately before drop', async () => {
  const ep = await run('drag')
  const rows = decisions(ep)
  assert.equal(rows.length, 3)
  const { captured, beforeInput } = inspectFrames(ep, rows[0]!)
  assert.equal(captured.held, null)
  assert.ok(beforeInput.held?.label)
  assert.equal(beforeInput.progress, 0)
  assert.equal(rows[0]!.outcome, 'hit')
})
