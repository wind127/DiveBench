import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { nodeSurface } from '../node/surface'
import { makeSensor } from '../src/render/sensor'
import { Trial } from '../src/core/engine'
import { TASKS } from '../src/core/spec'

// A CLI block reuses its canvas across tasks. Each first observation must still
// be identical to an isolated run on a new surface, including transparent overlays.
test('reusing a render surface across different tasks cannot change the next observation', () => {
  const shared = makeSensor(nodeSurface)
  const hash = (data: string) => createHash('sha256').update(data).digest('hex')
  for (const seed of [396, 8985]) {
    for (const task of TASKS) {
      const t = new Trial({ seed, task, pace: 'standard' })
      const single = makeSensor(nodeSurface)
      const actual = shared(t)
      const expected = single(t)
      assert.equal(hash(actual.png()), hash(expected.png()), task + ' ' + seed)
      assert.equal(actual.instruction, expected.instruction)
      t.tick(t.limit - 1)
      assert.equal(hash(shared(t).png()), hash(single(t).png()), 'final ' + task + ' ' + seed)
    }
  }
})
