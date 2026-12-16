import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('public evidence reproduces scores, links to runs, and can be inspected frame by frame', async ({
  page,
}) => {
  await page.goto('/#/leaderboard')
  await page.getByRole('button', { name: 'Verify locally' }).click()
  await expect(page.getByRole('button', { name: 'Verified' })).toBeVisible({ timeout: 25000 })
  await page.getByRole('combobox', { name: 'Filter by task' }).selectOption('tracking')
  await expect(page.locator('table tbody tr').first()).toBeVisible()
  await page.locator('.results-table tbody a').first().click()
  await expect(page.locator('.proof-ok')).toBeVisible()
  await page.locator('.replay-row').first().click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Moving targets')
  await page.getByRole('button', { name: 'Next event' }).click()
  await expect(page.getByRole('slider', { name: 'Replay position' })).not.toHaveValue('0')
  await page.getByRole('button', { name: 'Play replay' }).click()
  await expect(page.getByRole('button', { name: 'Pause replay' })).toBeVisible()
  await page.getByRole('button', { name: 'Pause replay' }).click()
  const toggle = page.getByRole('button', { name: /Decision inspector/ })
  await toggle.click()
  await expect(page.locator('.inspect-frames canvas')).toHaveCount(2)
  await page.locator('.decision-plot button').first().click()
  await expect(page.locator('.decision-plot button').first()).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Jump to input' }).click()
  await expect(page.getByRole('slider', { name: 'Replay position' })).not.toHaveValue('0')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Play replay' })).toBeVisible()
})

test('small screens and tablets contain wide tables without page overflow', async ({ page }) => {
  test.setTimeout(90000)
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    for (const [path, selector] of [
      ['arena', '.setup-body'],
      ['leaderboard', '.breakdown'],
      ['replays', '.replay-row'],
      ['guide/agents', 'article'],
      ['desktop', '.suite-setup'],
      ['lab', '.curve'],
    ] as const) {
      await page.goto('/#/' + path)
      await expect(page.locator(selector).first()).toBeVisible()
      await expect(page.locator('nav a[aria-current]').first()).toHaveAttribute(
        'href',
        '#/' + path.split('/')[0],
      )
      await page.evaluate(() => document.fonts.ready)
      const excess = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(excess, path + ' at ' + width).toBeLessThanOrEqual(0)
      if (path === 'arena') {
        const { stage, setup } = await page.evaluate(() => ({
          stage: document.querySelector('.stage')!.clientHeight,
          setup: document.querySelector('aside.setup')!.clientHeight,
        }))
        expect(stage).toBeLessThan(730)
        if (width >= 1024) expect(Math.abs(stage - setup)).toBeLessThan(20)
      }
    }
  }
})

test('the main screens pass automated WCAG A and AA checks', async ({ page }) => {
  test.setTimeout(90000)
  for (const [path, selector] of [
    ['arena', '.setup-body'],
    ['leaderboard', '.breakdown'],
    ['replays', '.replay-row'],
    ['guide', 'article'],
    ['desktop', '.suite-setup'],
    ['lab', '.curve'],
  ] as const) {
    await page.goto('/#/' + path)
    await page.locator(selector).first().waitFor()
    const report = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    const failures = report.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
    }))
    expect.soft(failures, path).toEqual([])
  }
})
