import { test, expect, type Page } from '@playwright/test'
import { Trial, center } from '../src/core/engine'
import { parseEvidence } from '../src/core/record'
import { HEIGHT, type Point, type Task, TASK_INFO, WIDTH } from '../src/core/spec'
import { readFileSync } from 'node:fs'

const exact = (name: string) => ({ name, exact: true })
const button = (page: Page, name: string) => page.getByRole('button', exact(name))
const select = (page: Page, name: string) => page.getByRole('combobox', exact(name))
async function start(page: Page, task: Task, manual = false) {
  await page.goto('/#/arena')
  if (manual) await select(page, 'Match mode').selectOption('human')
  await button(page, TASK_INFO[task].title).click()
  await button(page, 'Start match').click()
  await expect(page.locator('.state-running')).toBeVisible()
}
async function download(page: Page) {
  const file = page.waitForEvent('download')
  await button(page, 'Export JSON').click()
  const output = await file
  return parseEvidence(readFileSync(await output.path(), 'utf8')).episodes
}
async function toScreen(page: Page, p: Point) {
  const bounds = await page.locator('canvas.interactive').boundingBox()
  if (!bounds) throw new Error('Task is not interactive')
  return {
    x: bounds.x + (p.x / WIDTH) * bounds.width,
    y: bounds.y + (p.y / HEIGHT) * bounds.height,
  }
}
const fixture = (task: Task) => new Trial({ task, seed: 403, pace: 'standard' })
const item = (t: Trial, label: string, role?: string) =>
  center(t.widgets().find((w) => w.label === label && (!role || w.role === role))!)
async function click(page: Page, p: Point) {
  const { x, y } = await toScreen(page, p)
  await page.mouse.click(x, y)
}

test('a live race produces a verified two-lane replay and stores local history', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await start(page, 'tracking')
  await expect(button(page, 'Stop match')).toBeEnabled()
  await expect(page.locator('.events .event').first()).toBeVisible()
  await expect(button(page, 'Run again')).toBeVisible({ timeout: 18000 })
  const episodes = await download(page)
  expect(episodes).toHaveLength(2)
  expect(episodes[0]!.metrics.correct).toBeGreaterThanOrEqual(3)
  expect(episodes[0]!.env.clock).toBe('wall')
  await button(page, 'Previous event').click()
  await button(page, 'Play replay').click()
  await expect(button(page, 'Play replay')).toBeVisible()
  await page.getByRole('link', exact('Replays')).click()
  await expect(page.locator('.replay-row')).toHaveCount(1)
  await page.locator('.replay-row').first().click()
  await select(page, 'Playback speed').selectOption('0.5')
  await button(page, 'Play replay').click()
  await button(page, 'Pause replay').click()
  await button(page, 'Next event').click()
  await expect(page.locator('input[aria-label="Replay position"]')).not.toHaveValue('0')
  expect(errors).toEqual([])
})
test('operator changes are recorded and the same change reaches both contestants', async ({
  page,
}) => {
  await start(page, 'redirect')
  await expect(page.locator('.metric-table tbody tr').first()).toContainText('1/3')
  await page.locator('.steer button:enabled').first().click()
  await expect(page.locator('.metric-table tbody tr').first()).toContainText('2/4')
  await expect(button(page, 'Run again')).toBeVisible()
  const episodes = await download(page)
  const changes = episodes.map((e) => e.events.filter((x) => x.input.type === 'steer'))
  expect(changes[0]).toHaveLength(1)
  expect(changes[1]).toEqual(changes[0])
  expect(episodes[0]!.metrics.interruptionCount).toBe(3)
  expect(episodes[1]!.metrics.interruptionCount).toBe(3)
})
test('real mouse drag works at a scaled viewport and requires a held pointer', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 890 })
  await start(page, 'drag', true)
  const t = fixture('drag')
  for (const label of t.course.files) {
    const a = await toScreen(page, item(t, label, 'file')),
      b = await toScreen(page, item(t, label, 'folder'))
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    await page.mouse.move(b.x, b.y, { steps: 8 })
    await page.waitForTimeout(90)
    await page.mouse.up()
  }
  await expect(button(page, 'Run again')).toBeVisible()
  const [ep] = await download(page)
  expect(ep!.metrics.success).toBeTruthy()
  expect(ep!.events.some((e) => e.input.type === 'move')).toBeTruthy()
})
test('desktop mode accepts real menu input and stores only the declared controller label', async ({
  page,
}) => {
  await page.goto('/#/arena')
  await select(page, 'Match mode').selectOption('desktop')
  await page.getByLabel('Agent name').fill('Test controller')
  await button(page, 'Nested menus').click()
  await button(page, 'Start match').click()
  await expect(page.locator('canvas.interactive')).toBeVisible()
  const t = fixture('menu')
  for (const word of t.course.path) {
    const p = item(t, word)
    await click(page, p)
    t.press(t.now + 1, { type: 'click', ...p })
  }
  await expect(button(page, 'Run again')).toBeVisible()
  const [ep] = await download(page)
  expect(ep!.agent.kind).toBe('desktop')
  expect(ep!.agent.name).toBe('Test controller')
  expect(ep!.metrics.cost.usd).toBeNull()
  expect(ep!.metrics.success).toBe(true)
})
test('the pop-up blocks the old button until dismissed', async ({ page }) => {
  await start(page, 'popup', true)
  const t = fixture('popup')
  await click(page, item(t, 'Prepare'))
  await expect(page.getByRole('application')).toHaveAccessibleName(/Dismiss the pop-up/)
  t.tick(t.course.popupAt)
  await click(page, item(t, t.course.dialog))
  await click(page, item(fixture('popup'), 'Save copy'))
  await expect(button(page, 'Run again')).toBeVisible()
  const [ep] = await download(page)
  expect(ep!.metrics.success).toBe(true)
  expect(ep!.metrics.interruptMs).toHaveLength(1)
})
test('real keyboard input reaches a focused field and invalid evidence cannot be imported', async ({
  page,
}) => {
  await start(page, 'sequence', true)
  const t = fixture('sequence')
  for (const word of ['New', t.course.team, 'Code']) {
    const p = item(t, word)
    await click(page, p)
    t.press(t.now + 1, { type: 'click', ...p })
  }
  await page.keyboard.type(t.course.code)
  await page.keyboard.press('Enter')
  await expect(button(page, 'Run again')).toBeVisible()
  const eps = await download(page)
  expect(eps[0]!.metrics.success).toBe(true)
  await page.goto('/#/replays/local')
  const input = page.locator('input[type=file]')
  const file = (episodes: unknown) => ({
    name: 'replay.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ protocol: 'divebench/1.0', episodes })),
  })
  await input.setInputFiles(file(eps))
  await expect(page.getByRole('link', exact('Imported'))).toBeVisible()
  eps[0]!.metrics.score = 1
  await input.setInputFiles(file(eps))
  await expect(page.getByRole('alert')).toContainText('Invalid evidence')
})
test('agent selection, seed validation, stop, reset and Chinese navigation', async ({ page }) => {
  await page.goto('/#/arena')
  await page.locator('#seed').fill('2147483648')
  await expect(button(page, 'Start match')).toBeDisabled()
  await button(page, 'Reset settings').click()
  await button(page, 'Swap agents').click()
  await expect(select(page, 'Agent A')).toHaveValue('pixel')
  await select(page, 'Agent A').selectOption('anchor')
  await button(page, 'Extended').click()
  await button(page, 'Start match').click()
  await expect(page.locator('.clock')).toContainText('55.00 s')
  await button(page, 'Stop match').click()
  await expect(button(page, 'Run again')).toBeVisible()
  const eps = await download(page)
  expect(eps.every((e) => e.metrics.reason === 'cancelled')).toBe(true)
  await button(page, '切换为中文').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('实时竞技场')
  await page.getByRole('navigation').getByText('使用指南').click()
  await expect(page.locator('article')).toContainText('快速开始')
})
