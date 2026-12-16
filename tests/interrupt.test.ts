import test from 'node:test'
import assert from 'node:assert/strict'
import { type Call, FREE, type Team } from '../src/core/spec'
import { handoff, interruptEnv, READERS, reduceInterrupt, revisedTeam } from '../src/core/interrupt'
import { center, Trial } from '../src/core/engine'
import { collection, rank, record, verify } from '../src/core/record'

function probe(i: 0 | 1, seed: number, miss = false) {
  const t = new Trial({ task: 'redirect', seed, pace: 'standard' })
  const from = t.route
  const to = revisedTeam(from, seed)
  assert.notEqual(from, to)
  t.press(125, { type: 'steer', team: to })
  const calls: Call[] = []
  function dispatch(team: Team, frames: number[], at: number) {
    const click = { type: 'click' as const, ...center(t.widgets().find((w) => w.label === team)!) }
    t.press(at, click)
    calls.push({
      actions: [click],
      frames,
      capturedAt: i ? frames.at(-1)! : frames[0]!,
      returnedAt: at,
      usage: FREE,
    })
  }
  if (!miss) {
    dispatch(i ? to : from, [0, 80, 160, 240], 310)
    if (!i) dispatch(to, [320, 400, 480, 560, 640], 680)
  }
  t.tick(3000)
  dispatch(t.route, [3000, 3080, 3160], 3300)
  t.tick(t.limit)
  const ep = record(
    t,
    { kind: 'stream', version: 'pixel-240ms', name: READERS[i] },
    interruptEnv,
    calls,
  )
  return verify(collection([ep])).episodes[0]!
}
test('the intervention report distinguishes a stale click, recovery and a timely first click', () => {
  const a = handoff(probe(0, 42))
  const b = handoff(probe(1, 42))
  assert.deepEqual(
    [a.at, a.frameMs, a.clickMs, a.result, a.responseMs, a.stale, a.inFlight],
    [125, 0, 310, 'previous', 555, 1, true],
  )
  assert.deepEqual(
    [b.at, b.frameMs, b.clickMs, b.result, b.responseMs, b.stale, b.inFlight],
    [125, 240, 310, 'current', 185, 0, true],
  )
  assert.deepEqual(b.frames, [0, 80, 160, 240])
})
test('a correct click in the following scheduled round never answers a missed intervention', () => {
  const result = handoff(probe(1, 42, true))
  assert.equal(result.result, 'none')
  assert.equal(result.responseMs, null)
  assert.equal(result.frameMs, null)
  assert.equal(result.clickMs, null)
  assert.equal(result.inFlight, false)
})
test('edited cases can only enter a matched intervention study and cannot be ranked', () => {
  const seeds = [17, 42]
  const cases = seeds.flatMap((seed) => [probe(0, seed), probe(1, seed)])
  assert.throws(() => rank(cases), /exhibition/)
  const report = reduceInterrupt(cases, 120, seeds)
  assert.deepEqual(
    report.readers.map((r) => [r.current, r.previous, r.answered]),
    [
      [0, 2, 2],
      [2, 0, 2],
    ],
  )
  assert.deepEqual(report.ci95, [1, 1])
  assert.throws(() => reduceInterrupt(cases, 200, seeds), /before/)
  assert.throws(() => reduceInterrupt(cases.slice(1), 120, seeds), /grid/)
  assert.throws(() => reduceInterrupt([...cases.slice(0, 3), cases[0]!], 120, seeds), /Unmatched/)
})
