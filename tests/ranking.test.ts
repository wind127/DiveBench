import test from 'node:test'
import assert from 'node:assert/strict'
import { Trial, center } from '../src/core/engine'
import { assertComparable, rank, record } from '../src/core/record'
import { DEFAULT_ENV } from '../src/core/spec'

test('ranking groups interleaved tasks once and pairs scores in numeric seed order', () => {
  const env = { ...DEFAULT_ENV, surface: 'desktop', clock: 'wall', delayMs: 0 } as const
  const agent = { name: 'Player', kind: 'human', version: '1' } as const
  const seeds = Array.from({ length: 128 }, (_, i) => i)
  const menuScores: number[] = []
  let reads = 0
  const episodes = seeds.toReversed().flatMap((seed) =>
    (['menu', 'tracking'] as const).map((task) => {
      const trial = new Trial({ task, seed, pace: 'standard' })
      if (task === 'menu') {
        for (const label of trial.course.path) {
          const target = trial.widgets().find((w) => w.label === label)!
          trial.press(trial.now + 50 + seed, { type: 'click', ...center(target) })
        }
      } else trial.tick(trial.limit)
      const ep = record(trial, agent, env)
      if (task === 'menu') menuScores[seed] = ep.metrics.score
      ep.settings = {
        ...ep.settings,
        get seed() {
          reads++
          return seed
        },
      }
      return ep
    }),
  )
  const row = rank(episodes)[0]!
  assert.deepEqual(
    row.seedScores,
    menuScores.map((score) => score / 2),
  )
  assert.deepEqual(row.tasks.find((task) => task.task === 'menu')!.seedScores, menuScores)
  // Allow sorting and replay, but not a full row scan per seed or duplicate check.
  assert.ok(reads < episodes.length * 64, `Read seeds ${reads} times`)
  assert.throws(() => assertComparable([...episodes, episodes[0]!]), /Duplicate/)
  assert.throws(() => assertComparable(episodes.slice(1)), /same set of tasks/)
})
