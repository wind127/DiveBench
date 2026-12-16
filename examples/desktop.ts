/**
 * Exercise the desktop path like an external controller. Only visible browser pixels
 * and the task's accessible instruction label inform the policy. No Trial access.
 */
import { chromium, type Page } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { createPilot, trainReader } from '../src/agents/vision'
import { type Command, type Point, HEIGHT, WIDTH, SETTINGS } from '../src/core/spec'
import { identical, parseEvidence, rank } from '../src/core/record'
import { nodeSurface } from '../node/surface'
import { makeBridge } from '../node/bridge'

const { values: o } = parseArgs({
  options: {
    out: { type: 'string' },
    seed: { type: 'string' },
    pace: { type: 'string' },
    pilot: { type: 'string' },
    study: { type: 'boolean' },
  },
})
const name = o.pilot ?? 'pixel'
if (name !== 'vector' && name !== 'pixel') throw new Error('Choose --pilot pixel or --pilot vector')
const label =
  (name === 'vector' ? 'Playwright Vector' : 'Playwright Pixel') +
  (o.study ? ' single session' : '')
if (o.study && (o.seed !== undefined || o.pace !== undefined))
  throw new Error('--study fixes both the seeds and pace')
const seed = SETTINGS.shape.seed.parse(Number(o.seed ?? 396))
const pace = SETTINGS.shape.pace.parse(o.pace ?? 'standard')
const output = o.out ?? 'runs/desktop-' + Date.now() + '.json'
if (existsSync(output)) throw new Error('Choose a new output file')
if (!existsSync('dist/index.html')) throw new Error('Run npm run build first')
const reader = trainReader(nodeSurface)
const where = (origin: Point, p: Point) => ({ x: origin.x + p.x + 0.5, y: origin.y + p.y + 0.5 })

async function apply(page: Page, origin: Point, action: Command) {
  if (action.type === 'click') {
    const p = where(origin, action)
    await page.mouse.click(p.x, p.y)
  } else if (action.type === 'drag') {
    const a = where(origin, action.path[0]!)
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    try {
      for (let i = 1; i < action.path.length; i++) {
        const b = where(origin, action.path[i]!)
        await page.mouse.move(b.x, b.y, { steps: 8 })
        await wait((action.durationMs ?? 280) / (action.path.length - 1))
      }
    } finally {
      await page.mouse.up()
    }
  } else if (action.type === 'text') await page.keyboard.type(action.text, { delay: 25 })
  else if (action.type === 'key') await page.keyboard.press(action.key)
  else if (action.type === 'wait') await wait(action.ms)
  else throw new Error('Example did not expect ' + action.type)
}

async function operate(page: Page) {
  const dialog = page.getByRole('dialog')
  const screen = dialog.getByRole('application')
  const ctx = createCanvas(WIDTH, HEIGHT).getContext('2d')
  const controller = new AbortController()
  const start = performance.now()
  // Estimate frame age from the time spent capturing and reading this screenshot.
  const driver = () =>
    createPilot(name === 'vector' ? 'vector' : 'pixel', reader, (frame) =>
      Math.max(0, Math.round(performance.now() - start - frame.elapsedMs)),
    )
  let pilot = driver()
  let count = 0
  let active = false
  await page.getByRole('button', { name: 'Start suite' }).click()
  await dialog.waitFor()
  const until = start + (o.study ? 510000 : pace === 'extended' ? 375000 : 100000)
  while (await dialog.isVisible()) {
    if (performance.now() > until) throw new Error('Desktop suite did not end')
    if (!(await screen.isVisible())) {
      active = false
      await wait(40)
      continue
    }
    if (!active) {
      pilot = driver()
      active = true
      count++
    }
    const clip = await screen.boundingBox({ timeout: 500 }).catch(() => null)
    if (!clip) continue
    if (clip.width !== WIDTH || clip.height !== HEIGHT)
      throw new Error('Expected a 960 × 540 desktop viewport')
    const instruction = await screen.getAttribute('aria-label', { timeout: 500 }).catch(() => null)
    if (!instruction) continue
    const elapsedMs = Math.round(performance.now() - start)
    const bytes = await page.screenshot({ clip, scale: 'css', type: 'png' })
    const image = await loadImage(bytes)
    if (image.width !== WIDTH || image.height !== HEIGHT)
      throw new Error('Unexpected captured size')
    ctx.drawImage(image, 0, 0)
    const decision = await pilot.decide(
      {
        width: WIDTH,
        height: HEIGHT,
        elapsedMs,
        instruction,
        pixels: () => ctx.getImageData(0, 0, WIDTH, HEIGHT).data,
        png: () => 'data:image/png;base64,' + bytes.toString('base64'),
      },
      controller.signal,
    )
    if (!(await screen.isVisible())) continue
    for (const action of decision.actions) await apply(page, clip, action)
  }
  if (count !== (o.study ? 36 : 6))
    throw new Error('Unexpected number of visible tasks, observed ' + count)
  const file = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export suite' }).click()
  const raw = readFileSync(await (await file).path(), 'utf8')
  const evidence = parseEvidence(raw)
  const { desktopCases } = await import('../src/core/desktop')
  if (
    !identical(
      evidence.episodes.map((e) => e.settings),
      desktopCases(seed, pace, !!o.study),
    )
  )
    throw new Error('Unexpected task set')
  const summary = rank(evidence.episodes, true)[0]!.summary
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, raw, { flag: 'wx' })
  console.table(
    evidence.episodes.map((e) => ({
      seed: e.settings.seed,
      task: e.settings.task,
      reason: e.metrics.reason,
      correct: e.metrics.correct,
      attempts: e.metrics.attempts,
      duration: e.metrics.durationMs,
    })),
  )
  console.log(
    summary.completed + '/' + summary.count + ' tasks · ' + summary.score + ' points · ' + output,
  )
}

const server = makeBridge(new Map())
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const edge =
  process.platform === 'win32' &&
  existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')
try {
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No loopback address')
  const origin = 'http://127.0.0.1:' + address.port
  const browser = await chromium.launch({
    headless: true,
    channel: edge ? 'msedge' : undefined,
    args: ['--disable-gpu'],
  })
  try {
    const page = await browser.newPage({
      viewport: { width: 1400, height: 900 },
      deviceScaleFactor: 1,
      locale: 'en-US',
    })
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    )
    await page.goto(
      origin +
        '/#/desktop?name=' +
        encodeURIComponent(label) +
        (o.study ? '&set=study' : '&seed=' + seed + '&pace=' + pace),
    )
    await operate(page)
  } finally {
    await browser.close()
  }
} finally {
  server.closeAllConnections()
  server.close()
}
