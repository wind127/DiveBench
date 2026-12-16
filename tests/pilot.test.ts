import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { parseEvidence, rank, assertComparable } from '../src/core/record'
import { TASKS } from '../src/core/spec'

const pilot = (name: string) =>
  parseEvidence(readFileSync('experiments/pilot/' + name + '.json', 'utf8')).episodes

test('the terminal pilot preserves expired calls, recoveries and both timeouts', () => {
  const example = pilot('menu')
  assert.equal(example.length, 1)
  assert.equal(example[0]!.metrics.durationMs, 21900)
  assert.equal(example[0]!.metrics.correct, 3)
  const cases = pilot('session')
  assert.deepEqual(
    cases.map((e) => e.settings.task),
    TASKS,
  )
  assert.ok(
    cases.every(
      (e) =>
        e.settings.seed === 481226190 && e.agent.kind === 'http' && e.settings.pace === 'extended',
    ),
  )
  const row = rank(cases, true)[0]!
  assert.deepEqual(
    cases.map((e) => e.metrics.correct),
    [1, 3, 2, 3, 8, 3],
  )
  assert.equal(row.summary.completed, 4)
  assert.equal(row.summary.attempts, 27)
  assert.equal(row.summary.frameCount, 20)
  assert.equal(row.summary.interrupted, 3)
  assert.equal(row.summary.stale, 1)
  assert.equal(row.summary.cost.usd, null)
  assert.equal(cases[2]!.calls.at(-1)!.actions.length, 0)
  assert.deepEqual(
    cases[2]!.events.map((e) => e.at),
    [9369, 13703],
  )
})

test('the desktop browser pilot matches the on-screen summary and stays separate', () => {
  const cases = pilot('browser')
  const row = rank(cases, true)[0]!
  assert.ok(
    cases.every(
      (e) =>
        e.settings.seed === 1682535 && e.agent.kind === 'desktop' && e.settings.pace === 'extended',
    ),
  )
  assert.deepEqual(
    cases.map((e) => e.metrics.correct),
    [1, 3, 3, 3, 8, 3],
  )
  assert.equal(row.summary.score, 69.497)
  assert.equal(row.summary.completed, 5)
  assert.equal(row.summary.accuracy, 0.875)
  assert.equal(row.summary.responseP50, 8498.5)
  assert.equal(row.summary.interrupted, 3)
  assert.equal(row.summary.cost.usd, null)
  assert.equal(row.summary.frameCount, 0)
  assert.throws(() => assertComparable([...cases, ...pilot('session')], true), /surface/)
})
