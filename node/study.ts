import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setImmediate as nextTurn } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { createPilot, trainReader } from '../src/agents/vision'
import { DELAYS, reduceDelay, type Study } from '../src/core/latency'
import { collection, type Episode, identical, parseEvidence } from '../src/core/record'
import { Session } from '../src/core/runner'
import { DEFAULT_ENV, VERSION } from '../src/core/spec'
import { makeSensor } from '../src/render/sensor'
import { nodeSurface } from './surface'
import { testSeeds } from './suites'

const { values } = parseArgs({
  options: { out: { type: 'string' }, check: { type: 'boolean' }, compare: { type: 'boolean' } },
})
const published = join('public', 'data', 'latency')
const check = !!values.check
const folder = values.out ?? (check ? published : join('runs', 'latency-' + Date.now()))
if (!check) {
  if (existsSync(folder)) throw new Error('Choose a new output folder')
  mkdirSync(folder, { recursive: true })
}
const reader = trainReader(nodeSurface)
const sensor = makeSensor(nodeSurface)
const study: Study = { protocol: VERSION, seeds: testSeeds(20), points: [] }
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
for (const delayMs of DELAYS) {
  const filename = delayMs + '.json'
  const file = join(folder, filename)
  if (!check) {
    const episodes: Episode[] = []
    for (const seed of study.seeds)
      for (const name of ['vector', 'pixel'] as const) {
        const session = new Session({
          agent: createPilot(name, reader, delayMs),
          sensor,
          settings: { task: 'tracking', seed, pace: 'standard' },
          env: { ...DEFAULT_ENV, delayMs },
        })
        episodes.push(await session.run())
        await nextTurn()
      }
    writeFileSync(file, JSON.stringify(collection(episodes)) + '\n', { flag: 'wx' })
  }
  const bytes = readFileSync(file)
  const { episodes } = parseEvidence(bytes.toString('utf8'))
  const point = reduceDelay(episodes, delayMs, study.seeds)
  if (values.compare && !bytes.equals(readFileSync(join(published, filename))))
    throw new Error('Trace mismatch at ' + delayMs + ' ms')
  if (delayMs === DEFAULT_ENV.delayMs) {
    const reference = parseEvidence(readFileSync(join('public', 'data', 'reference.json'), 'utf8'))
    for (const ep of episodes) {
      const original = reference.episodes.find(
        (r) =>
          r.agent.name === ep.agent.name &&
          r.settings.task === 'tracking' &&
          r.settings.seed === ep.settings.seed,
      )
      if (!identical(ep, original))
        throw new Error('200 ms condition did not match the independently run reference suite')
    }
  }
  console.log(
    delayMs + ' ms',
    point.policies
      .map(
        (p) =>
          p.name +
          ' ' +
          p.correct +
          '/' +
          p.targets +
          ' targets, ' +
          p.completed +
          '/' +
          p.count +
          ' tasks',
      )
      .join(' | '),
  )
  study.points.push({ ...point, sha256: sha(bytes) })
}
const manifest = join(folder, 'index.json')
if (check) {
  if (!identical(study, JSON.parse(readFileSync(manifest, 'utf8'))))
    throw new Error('Stale latency study manifest')
} else writeFileSync(manifest, JSON.stringify(study, null, 2) + '\n', { flag: 'wx' })
console.log('Verified ' + DELAYS.length * study.seeds.length * 2 + ' paired trials in ' + folder)
