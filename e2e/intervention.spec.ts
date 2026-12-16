import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import type { InterruptStudy } from '../src/core/interrupt'

test('the intervention view selects a recorded turn and starts replay at its first clicks', async ({
  page,
}) => {
  const study: InterruptStudy = JSON.parse(readFileSync('public/data/interrupt/index.json', 'utf8'))
  await page.goto('/#/lab')
  await page.getByRole('link', { name: 'Instruction changes' }).click()
  const buttons = page.locator('.shift-chart button')
  await expect(buttons).toHaveCount(4)
  for (const [i, point] of study.points.entries()) {
    const button = buttons.nth(i)
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.lab-detail h2')).toHaveText(point.offset + ' ms')
    await expect(button.locator('strong')).toHaveText(
      point.readers.map((r) => r.current + '/' + r.count),
    )
    await expect(page.locator('.turn-line')).toHaveCount(2)
  }
  const seed = String(study.seeds[1])
  await page.getByRole('combobox', { name: 'Replay seed' }).selectOption(seed)
  await expect(page).toHaveURL(new RegExp('offset=280&seed=' + seed))
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Replay seed' })).toHaveValue(seed)
  await page.getByRole('button', { name: 'Inspect pair' }).click()
  await expect(page.getByRole('slider', { name: 'Replay position' })).not.toHaveValue('0')
  await expect(page.locator('.evidence-bar')).toContainText('exhibition')
  await page.getByRole('button', { name: /Decision inspector/ }).click()
  await expect(page.locator('.inspect-frames canvas')).toHaveCount(2)
  await buttons.first().click()
  await expect(page.locator('.lab-replay')).toHaveCount(0)
  await page.getByRole('link', { name: 'Input delay' }).click()
  await expect(page.locator('.curve')).toBeVisible()
})
test('the replication retains the matched seed and offset across shared links', async ({
  page,
}) => {
  await page.goto('/#/lab/interrupt?offset=200&seed=817')
  const bars = page.locator('.shift-chart button[aria-pressed=true] strong')
  await expect(bars).toHaveText(['0/6', '3/6'])
  const datasets = page.getByRole('combobox', { name: 'Collection' })
  await datasets.selectOption('1')
  await expect(bars).toHaveText(['0/6', '0/6'])
  await expect(page).toHaveURL(/offset=200&seed=817&run=2/)
  await page.reload()
  await expect(datasets).toHaveValue('1')
  await expect(page.getByRole('combobox', { name: 'Replay seed' })).toHaveValue('817')
  await expect(page.locator('.turn-detail').nth(1)).toContainText('187 ms')
  await expect(page.locator('a[href*="interrupt-repeat/200.json"]')).toHaveCount(1)
  await datasets.selectOption('0')
  await expect(page.locator('.turn-detail').nth(1)).toContainText('276 ms')
})

test('the intervention view rejects changed traces and altered summaries', async ({ page }) => {
  await page.route('**/data/interrupt/40.json', (route) =>
    route.fulfill({ contentType: 'application/json', body: '{}' }),
  )
  await page.goto('/#/lab/interrupt')
  await expect(page.getByRole('alert')).toContainText('could not be verified')
  await page.unroute('**/data/interrupt/40.json')
  const study: InterruptStudy = JSON.parse(readFileSync('public/data/interrupt/index.json', 'utf8'))
  study.points[0]!.readers[0]!.previous += 1
  await page.route('**/data/interrupt/index.json', (route) => route.fulfill({ json: study }))
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('could not be verified')
  await expect(page.locator('.shift-chart')).toHaveCount(0)
})
test('the change timeline fits small screens and stays readable in both languages', async ({
  page,
}) => {
  await page.goto('/#/lab/interrupt')
  await expect(page.locator('.turn-panel')).toBeVisible()
  for (const lang of ['en', 'zh']) {
    if (lang === 'zh') await page.getByRole('button', { name: '中文' }).click()
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 890 })
      await page.evaluate(() => document.fonts.ready)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
        lang + ' ' + width,
      ).toBeLessThanOrEqual(0)
    }
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      result.violations.map((v) => [v.id, v.nodes[0]?.target, v.nodes[0]?.failureSummary]),
    ).toEqual([])
  }
})
