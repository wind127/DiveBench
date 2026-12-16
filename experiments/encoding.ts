/** Measure transport encoding on identical pre-rendered frames. No agent or network. */
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { deepStrictEqual } from 'node:assert'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { screenPng } from '../node/png'
import '../node/surface'
import { Trial } from '../src/core/engine'
import { quantile, round } from '../src/core/metrics'
import { HEIGHT, TASKS, WIDTH } from '../src/core/spec'
import { makeSensor } from '../src/render/sensor'

const { values } = parseArgs({ options: { out: { type: 'string' } } })
const output = values.out ?? 'runs/encoding-' + Date.now() + '.json'
if (existsSync(output)) throw new Error('Choose a new output file')
const seed = 42
const repeats = 32
const canvas = createCanvas(WIDTH, HEIGHT)
const context = canvas.getContext('2d')
let first = true
const sensor = makeSensor((width, height) => {
  const c = first ? canvas : createCanvas(width, height)
  first = false
  return {
    context: c.getContext('2d') as unknown as CanvasRenderingContext2D,
    png: () => c.toDataURL('image/png'),
  }
})
const capture = () => context.getImageData(0, 0, WIDTH, HEIGHT).data
const encode = {
  native: () => canvas.toDataURL('image/png'),
  fast: () => screenPng(capture(), WIDTH, HEIGHT),
}
type Method = keyof typeof encode
const methods: Method[] = ['native', 'fast']
const read = async (png: string) => {
  const image = await loadImage(png)
  const copy = createCanvas(WIDTH, HEIGHT).getContext('2d')
  copy.drawImage(image, 0, 0)
  return copy.getImageData(0, 0, WIDTH, HEIGHT).data
}
const samples: {
  task: (typeof TASKS)[number]
  pair: number
  id: Method
  ms: number
  bytes: number
}[] = []
for (const task of TASKS) {
  sensor(new Trial({ task, seed, pace: 'standard' }))
  const pixels = capture()
  // Warm up each encoder and check the entire decoded RGBA frame once per task.
  for (const id of methods) deepStrictEqual(await read(encode[id]()), pixels)
  for (let i = 0; i < repeats; i++) {
    const order = i % 2 === 0 ? methods : [...methods].reverse()
    for (const id of order) {
      const start = performance.now()
      const data = encode[id]()
      const ms = round(performance.now() - start, 6)
      const bytes = Buffer.from(data.split(',')[1]!, 'base64').length
      samples.push({ task, pair: i, id, ms, bytes })
    }
  }
}
const summary = methods.map((id) => {
  const rows = samples.filter((s) => s.id === id)
  const times = rows.map((s) => s.ms)
  return {
    id,
    count: rows.length,
    p50: quantile(times, 0.5),
    p95: quantile(times, 0.95),
    medianBytes: quantile(
      rows.map((s) => s.bytes),
      0.5,
    ),
  }
})
const metadata = {
  seed,
  repeats,
  width: WIDTH,
  height: HEIGHT,
  node: process.version,
  platform: process.platform,
  arch: process.arch,
}
mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, JSON.stringify({ metadata, summary, samples }) + '\n', { flag: 'wx' })
console.table(summary)
console.log('Both encodings matched the source pixels on all six screens. Saved ' + output)
