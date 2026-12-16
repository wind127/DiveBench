import { createHash } from 'node:crypto'
export { suites, getSuite } from '../src/core/suites'
export { checkSuite } from '../src/core/record'

/** Choose the seed pool before running models. Never draw from a result table. */
export function testSeeds(n: number) {
  const seeds = Array.from(
    { length: n },
    (_, i) =>
      createHash('sha256')
        .update('DiveBench-v1-test-' + i)
        .digest()
        .readUInt32BE(0) % 10000,
  )
  if (new Set(seeds).size !== n) throw new Error('Seed pool contains a collision')
  return seeds
}
