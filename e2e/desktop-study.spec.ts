import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { desktopStudy } from '../src/core/desktop'
import { parseEvidence } from '../src/core/record'

const bytes = readFileSync('experiments/desktop/holdout.json')
const study = desktopStudy(parseEvidence(bytes.toString('utf8')).episodes)

test('browser holdout links the first attempt to a synchronized replay and the actual evidence', async ({
  page,
}) => {
  await page.goto('/#/desktop')
  await page.getByRole('link', { name: 'Browser test results' }).click()
  await expect(page.locator('.desktop-totals .section-title span')).toHaveText('72 episodes')
  await expect(page.locator('.landing-row button')).toHaveCount(10)
  const run = study.policies[1]!.runs[2]!
  await page.getByRole('combobox', { name: 'Replay seed' }).selectOption(String(run.seed))
  const wave = run.landings.findIndex((p) => p && !p.hit)
  expect(wave).toBeGreaterThanOrEqual(0)
  const point = page.getByRole('button', {
    name: new RegExp('Pixel wave ' + (wave + 1) + ' .*Miss'),
  })
  await point.click()
  await expect(point).toHaveAttribute('aria-pressed', 'true')
  const slider = page.getByRole('slider', { name: 'Replay position' })
  await expect(slider).toHaveValue(String(run.landings[wave]!.at))
  await page.reload()
  await expect(slider).toHaveValue(String(run.landings[wave]!.at))
  await page.getByRole('combobox', { name: 'Replay task' }).selectOption('drag')
  await expect(page.locator('.stage canvas')).toHaveCount(2)
  await expect(slider).toHaveValue('0')
  await expect(page.getByRole('button', { name: /Decision inspector/ })).toHaveCount(0)
  const file = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Evidence', exact: true }).click()
  expect(readFileSync(await (await file).path())).toEqual(bytes)
})

test('a changed desktop file cannot supply any displayed results', async ({ page }) => {
  await page.route('**/assets/holdout-*.json', (route) =>
    route.fulfill({ contentType: 'application/json', body: '{}' }),
  )
  await page.goto('/#/desktop/results')
  await expect(page.getByRole('alert')).toHaveText('Desktop evidence did not pass verification.')
  await expect(page.locator('.desktop-totals')).toHaveCount(0)
})

test('desktop results support keyboard use, translated labels and narrow windows', async ({
  page,
}) => {
  await page.goto('/#/desktop/results?seed=oops&task=invalid&wave=91')
  await expect(page.getByRole('combobox', { name: 'Replay task' })).toHaveValue('tracking')
  const first = page.locator('.landing-row button').first()
  await first.focus()
  await page.keyboard.press('Enter')
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  for (const lang of ['en', 'zh']) {
    if (lang === 'zh') await page.getByRole('button', { name: '中文' }).click()
    for (const width of [320, 360, 390, 768, 960, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate(() => document.fonts.ready)
      const excess = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(excess, lang + ' ' + width).toBeLessThanOrEqual(0)
    }
    const report = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      report.violations.map((v) => [v.id, v.nodes[0]?.target, v.nodes[0]?.failureSummary]),
    ).toEqual([])
  }
})
