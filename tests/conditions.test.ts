import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compareConditions, CONDITIONS, matchedModel } from '../src/core/conditions'
import { parseEvidence } from '../src/core/record'
import { getSuite } from '../src/core/suites'
import { TASKS } from '../src/core/spec'
import { bootstrap, mean, round } from '../src/core/metrics'

const testFile = (track: string) =>
  parseEvidence(readFileSync('public/data/' + track + '.json', 'utf8')).episodes

test('the decoder comparison requires both versions of the same chat policy', () => {
  const model = { kind: 'chat' as const, name: 'Shared', version: 'v2' }
  const constrained = { ...model, version: 'v2-schema1' }
  assert.ok(matchedModel('decoder', constrained, model))
  assert.ok(!matchedModel('pace', constrained, model))
  assert.ok(!matchedModel('decoder', model, constrained))
  assert.ok(!matchedModel('decoder', constrained, { ...model, name: 'Other' }))
  assert.ok(!matchedModel('decoder', constrained, { ...model, kind: 'http' }))
  assert.ok(!matchedModel('pace', constrained, { ...constrained, view: 'instruction-mask-v1' }))
})

test('each matched cell points at original evidence despite different file orders', () => {
  for (const contrast of ['pace', 'decoder'] as const) {
    const [first, second] = CONDITIONS[contrast]
    const lhs = testFile(first)
    const rhs = testFile(second).reverse()
    const seeds = getSuite(first).seeds
    const names = [
      ...new Set(
        lhs.flatMap((ep) =>
          rhs.some((other) => matchedModel(contrast, ep.agent, other.agent)) ? [ep.agent.name] : [],
        ),
      ),
    ]
    assert.ok(names.length >= 3)
    for (const name of names) {
      const { cases, counts, total, complete } = compareConditions(contrast, name, lhs, rhs)
      assert.equal(total, seeds.length * TASKS.length)
      assert.deepEqual(
        cases.map((row) => row[0]!.seed),
        seeds,
      )
      const deltas = seeds.map((seed) => {
        const solved = (rows: typeof lhs) =>
          rows.filter((e) => e.agent.name === name && e.settings.seed === seed && e.metrics.success)
            .length
        return ((solved(lhs) - solved(rhs)) * 100) / TASKS.length
      })
      assert.equal(complete.difference, round(mean(deltas)))
      assert.deepEqual(complete.ci95, bootstrap(deltas))
      assert.equal(complete.difference, round((100 * (counts.gain - counts.loss)) / total))
      assert.equal(
        Object.values(counts).reduce((n, k) => n + k, 0),
        total,
      )
      for (const { a, b, seed, task } of cases.flat()) {
        assert.ok(lhs.includes(a) && rhs.includes(b))
        for (const e of [a, b]) {
          assert.equal(e.agent.name, name)
          assert.equal(e.settings.seed, seed)
          assert.equal(e.settings.task, task)
        }
      }
    }
    assert.throws(() => compareConditions(contrast, names[0]!, lhs, rhs.slice(1)))
    assert.throws(() => compareConditions(contrast, 'Nobody', lhs, rhs), /matching/)
  }
})
