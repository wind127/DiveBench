import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { DESKTOP_SEEDS, desktopCases } from '../src/core/desktop'
import { center, Trial } from '../src/core/engine'
import { parseEvidence, rank } from '../src/core/record'
import { TASK_INFO, TASKS, WIDTH, HEIGHT } from '../src/core/spec'

test('desktop controller gets a stable screen, automatic transitions, a combined export and individual replays', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1200, height: 695 })
  await page.clock.install()
  await page.goto('/#/desktop?seed=396&pace=standard')
  await page.getByLabel('Agent name').fill('UI test')
  await page.getByRole('button', { name: 'Start suite' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  let initial: unknown
  for (const task of TASKS) {
    await page.clock.fastForward(1600)
    const canvas = dialog.locator('canvas.interactive')
    await expect(canvas).toBeVisible()
    await expect(dialog.locator('strong')).toHaveText(TASK_INFO[task].title)
    const box = (await canvas.boundingBox())!
    if (!initial) initial = box
    expect(box).toEqual(initial)
    expect(box.y).toBeGreaterThan(0)
    expect(box.y + box.height).toBeLessThanOrEqual(695)
    if (task === 'menu') {
      const trial = new Trial({ task, pace: 'standard', seed: 396 })
      for (const word of trial.course.path) {
        const p = center(trial.widgets().find((w) => w.label === word)!)
        await page.mouse.click(
          box.x + (box.width * p.x) / WIDTH,
          box.y + (box.height * p.y) / HEIGHT,
        )
        trial.press(trial.now + 1, { type: 'click', ...p })
        await page.clock.fastForward(40)
      }
    } else await page.clock.fastForward(TASK_INFO[task].limit + 40)
    await expect(dialog.locator('.intermission')).toBeVisible()
  }
  await page.clock.fastForward(1600)
  await expect(page.locator('.suite-row')).toHaveCount(6)
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export suite' }).click()
  const evidence = parseEvidence(readFileSync(await (await pending).path(), 'utf8'))
  expect(evidence.episodes.map((ep) => ep.settings.task)).toEqual(TASKS)
  const rows = rank(evidence.episodes, true)
  expect(rows[0]?.summary.completed).toBe(1)
  expect(rows[0]?.agent.name).toBe('UI test')
  expect(rows[0]?.summary.cost.usd).toBeNull()
  await page.locator('.suite-row').nth(2).click()
  await expect(page.getByRole('button', { name: 'Play replay' })).toBeVisible()
  expect(errors).toEqual([])
})

test('an operator can leave a partial desktop run and preserve the stop reason', async ({
  page,
}) => {
  await page.goto('/#/arena')
  await page.getByRole('combobox', { name: 'Match mode' }).selectOption('desktop')
  await page.getByLabel('Agent name').fill('Bench fixture')
  await page.getByRole('link', { name: 'Run all six tasks' }).click()
  await expect(page.getByLabel('Agent name')).toHaveValue('Bench fixture')
  await page.getByRole('button', { name: 'Start suite' }).click()
  await expect(page.locator('canvas.interactive')).toBeVisible()
  await page.getByRole('button', { name: 'Stop suite' }).click()
  await expect(page.locator('.suite-row')).toHaveCount(1)
  await expect(page.locator('.suite-row')).toContainText('Stopped')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Set up again' }).click()
  await expect(page.getByRole('button', { name: 'Start suite' })).toBeEnabled()
})

test('fixed study runs all 36 cases, retains the last seed and compares three controllers locally', async ({
  page,
}) => {
  test.setTimeout(70000)
  const uploads: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST') uploads.push(r.url())
  })
  await page.clock.install()
  await page.goto('/#/desktop?set=study&pace=extended&seed=327')
  const set = page.getByRole('combobox', { name: 'Task set' })
  await expect(set).toHaveValue('study')
  await expect(page.locator('.suite-config')).toContainText('396 s')
  await set.selectOption('single')
  await expect(page.getByLabel('Seed', { exact: true })).toHaveValue('327')
  await expect(page.getByRole('button', { name: 'Extended' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await set.selectOption('study')
  await page.getByLabel('Agent name').fill('Test Observer')
  await page.getByRole('button', { name: 'Start suite' }).click()
  const modal = page.getByRole('dialog')
  for (let i = 0; i < 36; i++) {
    const task = TASKS[i % 6]!
    await page.clock.fastForward(1600)
    await expect(modal.locator('canvas.interactive')).toBeVisible()
    await expect(modal.locator('strong')).toHaveText(TASK_INFO[task].title)
    await expect(modal).toContainText(i + 1 + ' / 36')
    await page.clock.fastForward(TASK_INFO[task].limit + 40)
    await expect(modal.locator('.intermission')).toBeVisible()
  }
  await page.clock.fastForward(1600)
  await expect(page.locator('.suite-row')).toHaveCount(36)
  await expect(page.locator('.suite-group')).toHaveText(DESKTOP_SEEDS.map((s) => 'Seed ' + s))
  const last = await page.locator('.suite-row').last().getAttribute('href')
  const exportSuite = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export suite' }).click()
  const own = parseEvidence(readFileSync(await (await exportSuite).path(), 'utf8'))
  expect(own.episodes.map((ep) => ep.settings)).toEqual(desktopCases(0, 'standard', true))
  expect(
    own.episodes.every((ep) => ep.metrics.reason === 'time_limit' && ep.metrics.cost.usd === null),
  ).toBe(true)
  await page.getByRole('button', { name: 'Compare locally' }).click()
  await expect(page.getByRole('heading', { name: 'Local comparison' })).toBeVisible()
  await expect(page).toHaveURL(/leaderboard\/import\/Test%20Observer/)
  const exportAll = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export comparison' }).click()
  const group = parseEvidence(readFileSync(await (await exportAll).path(), 'utf8'))
  expect(group.episodes).toHaveLength(108)
  const rows = rank(group.episodes, true)
  expect(rows.map((row) => row.summary.completed)).toEqual([36, 30, 0])
  expect(rows[2]!.agent.name).toBe('Test Observer')
  await page.goto('/' + last)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Play replay' })).toBeVisible()
  expect(uploads).toEqual([])
})
