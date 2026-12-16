import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { Trial, center } from '../src/core/engine'
import { maskedObservation, maskInstruction, MASK_ID } from '../src/agents/mask'
import { WIDTH, HEIGHT } from '../src/core/spec'
import { type Model, MODELS, menuEnv, reduceMenu } from '../src/core/menuStudy'
import { record } from '../src/core/record'
import { makeSensor } from '../src/render/sensor'
import { nodeSurface } from '../node/surface'
import { screenPng } from '../node/png'

test('instruction masking preserves the text channel, progress and every actionable pixel', async () => {
  const t = new Trial({ task: 'menu', seed: 17, pace: 'standard' })
  const frame = makeSensor(nodeSurface)(t)
  const before = new Uint8ClampedArray(frame.pixels())
  const masked = maskedObservation(frame, screenPng)
  assert.equal(masked.instruction, frame.instruction)
  assert.equal(masked.elapsedMs, frame.elapsedMs)
  assert.equal(masked.width, frame.width)
  const image = await loadImage(masked.png())
  const ctx = createCanvas(WIDTH, HEIGHT).getContext('2d')
  ctx.drawImage(image, 0, 0)
  const pixels = ctx.getImageData(0, 0, WIDTH, HEIGHT).data
  assert.deepEqual(pixels, masked.pixels())
  assert.deepEqual(before, frame.pixels())
  assert.notDeepEqual(pixels, before)
  const clean = createCanvas(WIDTH, HEIGHT).getContext('2d')
  clean.drawImage(await loadImage(frame.png()), 0, 0)
  clean.fillStyle = '#0e2348'
  clean.fillRect(44, 8, 800, 40)
  assert.deepEqual(pixels, clean.getImageData(0, 0, WIDTH, HEIGHT).data)
  assert.deepEqual(pixels.slice(56 * WIDTH * 4), before.slice(56 * WIDTH * 4))
  const wrapped = maskInstruction(
    {
      info: { kind: 'chat', version: '1', name: 'Example' },
      decide: (f) => {
        assert.deepEqual(f.pixels(), pixels)
        return { actions: [{ type: 'wait', ms: 80 }] }
      },
    },
    screenPng,
  )
  assert.equal(wrapped.info.view, MASK_ID)
  assert.deepEqual((await wrapped.decide(frame, new AbortController().signal)).actions, [
    { type: 'wait', ms: 80 },
  ])
})

function sample(seed: number, masked: boolean, model: Model) {
  const t = new Trial({ task: 'menu', seed, pace: 'standard' })
  if (!masked) t.press(300, { type: 'click', x: 140, y: 24 })
  else
    for (const item of t.course.path)
      t.press(t.now + 400, { type: 'click', ...center(t.widgets().find((w) => w.label === item)!) })
  t.tick(t.limit)
  return record(
    t,
    {
      kind: 'chat',
      version: 'Q4_K_M-Q8_0-schema1',
      name: model.name + (masked ? ' masked' : ' full'),
      view: masked ? MASK_ID : undefined,
    },
    menuEnv,
  )
}
test('header clicks and opened menus are different outcomes in matched seeds', () => {
  const model = MODELS[1]
  const seeds = [5, 8]
  const data = seeds.flatMap((s) => [sample(s, true, model), sample(s, false, model)])
  const stats = reduceMenu(data, model, seeds)
  assert.deepEqual(
    stats.conditions.map((c) => [c.header, c.clicks, c.firstHeader, c.opened, c.completed]),
    [
      [2, 2, 2, 0, 0],
      [0, 6, 0, 2, 2],
    ],
  )
  assert.deepEqual(stats.completion, { difference: 1, ci95: [1, 1] })
  for (const ep of data) delete ep.agent.view
  assert.throws(() => reduceMenu(data, model, seeds), /view information/)
})
