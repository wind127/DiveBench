import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('the self-reported browser check has six single-controller replays and an identical setup link', async ({
  page,
}) => {
  await page.goto('/#/desktop')
  await page.getByRole('link', { name: 'Watch a six-task browser pilot' }).click()
  await expect(page.locator('.replay-row')).toHaveCount(6)
  await expect(page.getByRole('combobox', { name: 'Compare with' })).toHaveCount(0)
  await expect(page.locator('.pilot-note')).toContainText('Excluded from ranking')
  await expect(page.locator('.proof-ok')).toContainText('Verified')
  await page.locator('.replay-row').filter({ hasText: 'Drag & drop' }).click()
  await expect(page.locator('.evidence-bar')).toContainText('desktop')
  await page.getByRole('button', { name: 'Next event' }).click()
  const at = await page.getByRole('slider', { name: 'Replay position' }).inputValue()
  expect(Number(at)).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Link to this moment' }).click()
  const url = await page.locator('.moment-code code').innerText()
  expect(url).toContain('#/replays/examples/drag-1682535-extended-desktop-')
  await page.goto(url)
  await expect(page.getByRole('slider', { name: 'Replay position' })).toHaveValue(at)
  await page.getByRole('link', { name: 'Try this suite' }).click()
  await expect(page.getByRole('textbox', { name: 'Seed' })).toHaveValue('1682535')
  await expect(page.getByRole('button', { name: 'Extended' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('terminal pilots preserve their own decisions, filters and scoring link with an unavailable leaderboard', async ({
  page,
}) => {
  await page.route('**/data/board.json', (r) => r.fulfill({ status: 503, body: '' }))
  await page.goto('/#/replays/realtime')
  await expect(page.getByRole('alert')).toContainText('unavailable')
  await page.goto('/#/guide/agents')
  await page.getByRole('link', { name: /Inspect a terminal/ }).click()
  await expect(page.locator('.replay-row')).toHaveCount(6)
  await page.getByRole('combobox', { name: 'Outcome' }).selectOption('other')
  await expect(page.locator('.replay-row')).toHaveCount(2)
  await page.locator('.replay-row').filter({ hasText: 'Nested menus' }).click()
  await page.getByRole('button', { name: /Decision inspector/ }).click()
  await expect(page.locator('.inspect-frames canvas')).toHaveCount(2)
  await expect(page.locator('.evidence-bar')).toContainText('canvas-node')
  await page.getByRole('link', { name: 'Scoring', exact: true }).click()
  await expect(page).toHaveURL(/#\/guide\/scoring$/)
})

test('example traces reject tampering and support both languages on narrow devices', async ({
  page,
}) => {
  await page.goto('/#/replays/examples')
  await expect(page.locator('.replay-row')).toHaveCount(12)
  await page.setViewportSize({ width: 320, height: 780 })
  for (const lang of ['en', 'zh']) {
    if (lang === 'zh') await page.getByRole('button', { name: '中文' }).click()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0)
    const report = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(report.violations.map((v) => [v.id, v.nodes[0]?.target])).toEqual([])
  }
  await page.route('**/assets/browser-*.json', (r) => r.fulfill({ json: {} }))
  await page.reload()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('.proof-ok,.replay-row')).toHaveCount(0)
})
