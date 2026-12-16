import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type { RestartStudy } from '../src/core/restart'

const manifest = (): RestartStudy =>
  JSON.parse(readFileSync('public/data/restart/index.json', 'utf8'))

test('model change study verifies each outcome and opens a replay for the selected pair', async ({
  page,
}) => {
  const data = manifest()
  await page.goto('/#/lab/interrupt')
  await page.getByRole('link', { name: 'Vision models' }).click()
  for (const p of data.points) {
    const button = page.getByRole('button', { name: p.model.name, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.restart-pair dd').nth(0)).toHaveText(p.policies[0]!.current + '/12')
    await expect(page.locator('.restart-pair dd').nth(3)).toHaveText(p.policies[1]!.current + '/12')
    await expect(page.locator('.result-key b')).toHaveText(
      p.policies.flatMap((g) => [g.current, g.previous, g.other, g.missing].map(String)),
    )
  }
  const seed = String(data.seeds.at(-1))
  await page.getByRole('combobox', { name: 'Replay seed' }).selectOption(seed)
  await expect(page).toHaveURL(new RegExp('model=qwen&seed=' + seed))
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Replay seed' })).toHaveValue(seed)
  await page.getByRole('button', { name: 'Inspect pair' }).click()
  await expect(page.getByRole('slider', { name: 'Replay position' })).not.toHaveValue('0')
  await expect(page.locator('.evidence-bar')).toContainText('exhibition')
  await page.getByRole('link', { name: 'Scripted controllers' }).click()
  await expect(page.locator('.shift-chart button')).toHaveCount(4)
})
test('cancellation view handles narrow screens in both languages', async ({ page }) => {
  await page.goto('/#/lab/restart?model=invalid&seed=1234567')
  await expect(page.locator('.turn-panel')).toBeVisible()
  for (const lang of ['en', 'zh']) {
    if (lang === 'zh') await page.getByRole('button', { name: '中文' }).click()
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate(() => document.fonts.ready)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
        lang + ' ' + width,
      ).toBeLessThanOrEqual(0)
    }
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      axe.violations.map((v) => [v.id, v.nodes[0]?.target, v.nodes[0]?.failureSummary]),
    ).toEqual([])
  }
})
test('corrupted cancellation counts prevent a verified result', async ({ page }) => {
  const study = manifest()
  study.points[1]!.policies[1]!.restarts += 1
  await page.route('**/data/restart/index.json', (route) => route.fulfill({ json: study }))
  await page.goto('/#/lab/restart')
  await expect(page.getByRole('alert')).toContainText('could not be verified')
  await expect(page.locator('.turn-panel')).toHaveCount(0)
})
