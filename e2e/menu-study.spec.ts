import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import type { MenuStudy } from '../src/core/menuStudy'

const study: MenuStudy = JSON.parse(readFileSync('public/data/menu/index.json', 'utf8'))
test('menu evidence compares matched screenshots and links directly to each pair', async ({
  page,
}) => {
  await page.goto('/#/lab')
  await page.getByRole('link', { name: 'Menu clicks' }).click()
  await expect(page.locator('.first-click canvas')).toHaveCount(2)
  for (const p of study.points) {
    await page.getByRole('button', { name: p.model.name }).click()
    for (const [i, c] of p.conditions.entries()) {
      await expect(page.locator('.menu-sample').nth(i).locator('dd')).toHaveText([
        c.completed + '/' + c.count,
        c.opened + '/' + c.count,
        c.header + '/' + c.clicks,
      ])
    }
  }
  const name = study.points.at(-1)!.model.key
  const seed = String(study.seeds[2])
  await page.getByRole('combobox', { name: 'Replay seed' }).selectOption(seed)
  await expect(page).toHaveURL(new RegExp('model=' + name + '&seed=' + seed))
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Replay seed' })).toHaveValue(seed)
  const pixels = await page.locator('.first-click canvas').evaluateAll((nodes) =>
    nodes.map((el) => {
      const c = (el as HTMLCanvasElement).getContext('2d')!
      const data = c.getImageData(44, 8, 800, 40).data
      let count = 0
      for (let i = 0; i < data.length; i += 4)
        if (data[i]! > 230 && data[i + 1]! > 230 && data[i + 2]! > 230) count++
      return count
    }),
  )
  expect(pixels[0]!).toBeGreaterThan(pixels[1]!)
  await page.getByRole('button', { name: 'Inspect pair' }).click()
  await expect(page.locator('.lab-replay .proof-ok')).toBeVisible()
  await page.getByRole('button', { name: /Decision inspector/ }).click()
  await page.locator('.inspector .segments button').last().click()
  await expect(page.locator('.inspect-frames canvas')).toHaveCount(2)
  await page.getByRole('button', { name: study.points[0]!.model.name }).click()
  await expect(page.locator('.lab-replay')).toHaveCount(0)
})

test('no menu summary can bypass verification of the model files', async ({ page }) => {
  await page.route('**/data/menu/venus.json', (route) =>
    route.fulfill({ body: '{}', contentType: 'application/json' }),
  )
  await page.goto('/#/lab/menu')
  await expect(page.getByRole('alert')).toContainText('could not be verified')
  await expect(page.locator('.menu-pair')).toHaveCount(0)
})

test('the menu comparison supports narrow viewports and accessible model selectors', async ({
  page,
}) => {
  await page.goto('/#/lab/menu')
  await expect(page.locator('.menu-pair')).toBeVisible()
  for (const lang of ['en', 'zh']) {
    if (lang === 'zh') await page.getByRole('button', { name: '中文' }).click()
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 880 })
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
