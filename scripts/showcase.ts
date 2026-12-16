/** Render the GitHub demo from one measured pair using the arena's canvas and overlay. */
import { type Canvas, createCanvas, GifDisposal, GifEncoder, loadImage } from '@napi-rs/canvas'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { nodeSurface } from '../node/surface'
import { restore } from '../src/core/engine'
import { parseEvidence, rank } from '../src/core/record'
import { type Context, rect, text, segment, circle } from '../src/render/draw'
import { paintBackdrop, drawScreen } from '../src/render/screen'
import { overlay } from '../src/web/overlay'

const { values } = parseArgs({
  options: { out: { type: 'string' }, poster: { type: 'boolean' }, at: { type: 'string' } },
})
const directory = values.out ?? 'runs/showcase'
const start = Number(values.at ?? 9170)
if (!Number.isInteger(start) || start < 0 || start >= 11000)
  throw new Error('Use milliseconds in [0, 11000)')
mkdirSync(directory, { recursive: true })
const { episodes, suite } = parseEvidence(readFileSync('public/data/stream.json', 'utf8'))
if (suite !== 'stream') throw new Error('Expected the streaming experiment')
const names = ['First frame', 'Latest frame']
const sorted = rank(episodes, true)
const agents = names.map((name) => sorted.find((row) => row.agent.name === name)!)
const pair = names.map((name) =>
  episodes.find(
    (ep) => ep.agent.name === name && ep.settings.seed === 9638 && ep.settings.task === 'tracking',
  )!,
)
if (
  agents.some((row) => row.summary.completed !== 30 || row.summary.count !== 36) ||
  pair.some((ep) => ep.metrics.durationMs !== 11000)
)
  throw new Error('Revisit the showcase copy for this dataset')
const width = 1200,
  height = 480
const x = 464,
  y = 42,
  w = 704,
  h = 396
const canvas = createCanvas(width, height)
const ctx = canvas.getContext('2d')
const c = ctx as unknown as Context
const colors = ['#4eeafa', '#ffa361']
const mark = await loadImage(readFileSync('public/mark.svg'))
const stage = nodeSurface(960, 540).context
const field = nodeSurface(960, 540).context
paintBackdrop(field)
const navy = '#0b1831',
  white = '#ffffff',
  muted = '#b6c9e8'
const bg = c.createLinearGradient(0, 0, width, height)
bg.addColorStop(0, '#0b1a38')
bg.addColorStop(1, '#0e2d61')
rect(c, 0, 0, width, height, bg)
rect(c, 43, 47, 54, 54, '#f3f7ff', 14)
ctx.drawImage(mark, 48, 53, 44, 42)
text(c, 'DiveBench', 112, 71, 47, white, 800)
text(c, 'The arena for real-time', 43, 157, 30, white, 740)
text(c, 'computer-use agents.', 43, 198, 30, '#8bb2ff', 740)
segment(c, 43, 249, 411, 249, '#3a5078', 1)
text(c, 'Both finished 30/36 tasks.', 43, 285, 22, white, 720)
text(c, 'Moving targets hit', 43, 321, 17, muted, 600)
for (const [i, row] of agents.entries()) {
  const hits = row.tasks.find((r) => r.task === 'tracking')!.correct
  const line = 369 + 42 * i
  text(c, row.agent.name, 43, line, 19, colors[i]!, 750)
  for (let k = 0; k < 30; k++)
    rect(c, 176 + 5.82 * k, line - 10, 4.12, 20, k < hits ? colors[i]! : '#354d72', 1.5)
  text(c, hits + '/30', 414, line, 20, white, 750, 'right')
}
rect(c, x - 1, y - 1, w + 2, h + 2, navy, 14, '#5277ab', 1.8)
circle(c, x + 8, 20, 4, colors[0]!)
text(c, 'Recorded duel', x + 22, 19, 15, '#e3efff', 760)
text(c, 'Seed 9638', x + w, 19, 15, '#e3efff', 680, 'right')
text(c, '11 s', x + w, 457, 15, muted, 650, 'right')

function render(at: number) {
  const lanes = pair.map(({ settings, events, calls, agent }) => ({
    t: restore(settings, events, at),
    calls,
    agent,
  }))
  const display = lanes.find((l) => !l.t.waveHit)?.t ?? lanes[0]!.t
  drawScreen(stage, display, field.canvas)
  overlay(stage, lanes, [0, 1], display, true)
  c.save()
  c.beginPath()
  c.roundRect(x, y, w, h, 14)
  c.clip()
  c.drawImage(stage.canvas, x, y, w, h)
  c.restore()
  rect(c, x, 456, w - 52, 4, '#415b80', 2)
  rect(c, x, 456, ((w - 52) * at) / 11000, 4, '#89bfff', 2)
}

render(start)
writeFileSync(join(directory, 'duel.png'), canvas.encodeSync('png'))
writeFileSync(
  join(directory, 'poster.webp'),
  (stage.canvas as unknown as Canvas).encodeSync('webp', 88),
)
const social = createCanvas(1200, 630)
const g = social.getContext('2d')
g.fillStyle = '#0b1a38'
g.fillRect(0, 0, 1200, 630)
g.drawImage(canvas, 0, 75)
writeFileSync(join(directory, 'social.png'), social.encodeSync('png'))
if (!values.poster) {
  const gif = new GifEncoder(width, height, { repeat: 0, quality: 2 })
  // Only encode changed pixels. The remaining area keeps the preceding frame.
  // Compare against the last encoded value so small changes cannot accumulate.
  const previous = new Uint8ClampedArray(width * height * 4)
  const frame = (left: number, top: number, a: number, b: number) => {
    const bytes = ctx.getImageData(left, top, a, b).data
    for (let row = 0; row < b; row++) {
      const src = (top + row) * width + left
      for (let col = 0; col < a; col++) {
        const p = 4 * (row * a + col),
          q = 4 * (src + col)
        if (
          top + row < 455 &&
          previous[q + 3] &&
          Math.abs(previous[q]! - bytes[p]!) < 5 &&
          Math.abs(previous[q + 1]! - bytes[p + 1]!) < 5 &&
          Math.abs(previous[q + 2]! - bytes[p + 2]!) < 5
        ) {
          bytes.fill(0, p, p + 4)
        } else {
          for (let j = 0; j < 4; j++) previous[q + j] = bytes[p + j]!
        }
      }
    }
    gif.addFrame(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), a, b, {
      delay: 100,
      left,
      top,
      disposal: GifDisposal.Keep,
    })
  }
  frame(0, 0, width, height)
  for (let i = 1; i < 110; i++) {
    render((start + i * 100) % 11000)
    frame(x, y, w, 419)
  }
  const bytes = gif.finish()
  writeFileSync(join(directory, 'duel.gif'), bytes)
  console.log('Rendered 110 frames from the 11-second trace.', bytes.length, 'bytes')
}
