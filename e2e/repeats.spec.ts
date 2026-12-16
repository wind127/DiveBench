import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { parseEvidence } from '../src/core/record'
import { decisions, repeatedMisses } from '../src/core/decisions'
import { publicReplay } from '../src/web/links'

const read = () => parseEvidence(readFileSync('public/data/extended.json', 'utf8')).episodes

test('open a published repeated miss, step across a long series and share the final input', async ({
  page,
}) => {
  const ep = read().find(
    (e) =>
      e.agent.name === 'Qwen3-VL 2B' && e.settings.task === 'sequence' && e.settings.seed === 3756,
  )!
  const rows = decisions(ep)
  const repeat = repeatedMisses(rows).sort((a, b) => b.length - a.length)[0]!
  expect(repeat.length).toBeGreaterThan(100)
  await page.goto('/?test=ignore' + publicReplay(ep, 'extended', repeat.fromMs))
  const slider = page.getByRole('slider', { name: 'Replay position' })
  await expect(slider).toHaveValue(String(repeat.fromMs))
  await page.getByRole('button', { name: /Decision inspector/ }).click()
  await expect(page.locator('.repeat-notice')).toContainText(String(repeat.length))
  await page.getByRole('button', { name: 'Last miss', exact: true }).click()
  await expect(slider).toHaveValue(String(repeat.toMs))
  const bars = page.locator('.decision-plot button')
  await expect(bars.nth(repeat.end)).toHaveAttribute('aria-pressed', 'true')
  expect(await page.locator('.decision-plot').evaluate((e) => e.scrollLeft)).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Link to this moment' }).click()
  const link = await page.locator('.moment-code code').innerText()
  expect(link).not.toContain('test=ignore')
  expect(link).toContain(publicReplay(ep, 'extended', repeat.toMs))
  await page.getByRole('button', { name: 'First miss', exact: true }).click()
  await expect(slider).toHaveValue(String(repeat.fromMs))
  await expect(page.locator('.moment-code')).toHaveCount(0)
  await bars.nth(repeat.start).press('ArrowRight')
  await expect(bars.nth(repeat.start + 1)).toHaveAttribute('aria-pressed', 'true')
  await page.goto(link)
  await expect(slider).toHaveValue(String(repeat.toMs))
})

test('a shared input highlights the exact decision and compares its distance from live controls', async ({
  page,
}) => {
  const ep = read().find(
    (e) =>
      e.agent.name === 'GUI-Owl 1.5 2B' && e.settings.task === 'popup' && e.settings.seed === 817,
  )!
  await page.goto('/' + publicReplay(ep, 'extended', 49777))
  await page.getByRole('button', { name: /Decision inspector/ }).click()
  await expect(page.locator('.repeat-notice')).toContainText('133')
  await expect(page.locator('.decision-plot button').last()).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.inspect-stats')).toContainText('(659, 346)')
  const bounds = page.locator('.click-geometry')
  await expect(bounds.last()).toContainText('Save copy')
  await expect(bounds.last()).toContainText('2 px outside')
  await page.getByRole('button', { name: 'First miss', exact: true }).click()
  await expect(page.getByRole('slider', { name: 'Replay position' })).toHaveValue('12507')
})

test('a private imported replay has no public sharing control', async ({ page }) => {
  await page.goto('/#/replays')
  await page.locator('input[type="file"]').setInputFiles('experiments/desktop/holdout.json')
  await page.locator('.replay-row').first().click()
  await expect(page.getByRole('slider', { name: 'Replay position' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Link to this moment' })).toHaveCount(0)
})
