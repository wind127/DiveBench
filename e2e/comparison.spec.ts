import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { parseEvidence } from '../src/core/record'
import { group } from '../src/web/data'

test('both decoder and pace contrasts preserve matched seeds and link each side to its own replay', async ({
  page,
}) => {
  await page.goto('/#/leaderboard/realtime')
  await page.getByRole('link', { name: 'Compare settings' }).click()
  await expect(page.locator('.outcome-grid button')).toHaveCount(72)
  await page.getByRole('combobox', { name: 'Vision model' }).selectOption('UI-Venus 1.5 2B')
  const cell = page.getByRole('button', { name: /Pop-up recovery · Seed 396 ·/ })
  await cell.click()
  await expect(cell).toHaveAttribute('aria-pressed', 'true')
  await cell.press('ArrowDown')
  await expect(page.locator('.paired-case .subtle')).toHaveText('Seed 817')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.paired-case h2')).toHaveText('Action sequence')
  await page.reload()
  await expect(page.locator('.outcome-grid [aria-pressed=true]')).toHaveAttribute(
    'aria-label',
    /Action sequence · Seed 817/,
  )
  await page.getByRole('link', { name: 'Watch B' }).click()
  await expect(page).toHaveURL(/#\/replays\/json\//)
  await expect(page.locator('.page-heading p')).toContainText('UI-Venus 1.5 2B  ·  Seed 817', {
    useInnerText: false,
  })
  await expect(page.getByRole('slider', { name: 'Replay position' })).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: 'Task pace' }).click()
  await expect(page.locator('.outcome-grid button')).toHaveCount(36)
  await page.getByRole('button', { name: /Moving targets · Seed 396 ·/ }).click()
  await page.getByRole('link', { name: 'Watch A' }).click()
  await expect(page).toHaveURL(/#\/replays\/extended\//)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Moving targets')
  await expect(page.locator('.evidence-bar')).toContainText('Extended')
})

test('early exits keep unserved scheduled interruptions in the replay denominator', async ({
  page,
}) => {
  const traces = parseEvidence(readFileSync('public/data/json.json', 'utf8'))
  const ep = traces.episodes.find(
    (e) =>
      e.settings.task === 'redirect' &&
      e.metrics.reason === 'agent_error' &&
      e.metrics.durationMs < 6000,
  )!
  const race = group([ep], 'public', 'json')[0]!
  const query = new URLSearchParams({ agent: ep.agent.name, task: ep.settings.task })
  await page.goto('/#/replays/json/' + race.id + '?' + query.toString())
  const slider = page.getByRole('slider', { name: 'Replay position' })
  await slider.press('End')
  await expect(page.getByRole('heading', { name: 'Match result' })).toBeVisible()
  const coverage = page.getByRole('row', { name: /Handled/ }).locator('td')
  await expect(coverage).toHaveText(ep.metrics.interruptMs.length + '/2')
})

test('an invalid evidence digest prevents display of the condition matrix', async ({ page }) => {
  await page.route('**/data/json.json', (route) =>
    route.fulfill({ body: '{}', contentType: 'application/json' }),
  )
  await page.goto('/#/lab/conditions')
  await expect(page.getByRole('alert')).toContainText('Could not verify')
  await expect(page.locator('.case-key')).toHaveCount(0)
})

test('model settings remain legible and accessible in both languages', async ({ page }) => {
  await page.goto('/#/lab/conditions?agent=missing&task=oops')
  await expect(page.locator('.case-key')).toBeVisible()
  for (const lang of ['en', 'zh']) {
    if (lang === 'zh') await page.getByRole('button', { name: '中文' }).click()
    for (const width of [320, 360, 390, 768, 900, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate(() => document.fonts.ready)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
        lang + ' ' + width,
      ).toBeLessThanOrEqual(0)
    }
    const report = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      report.violations.map((v) => [v.id, v.nodes[0]?.target, v.nodes[0]?.failureSummary]),
    ).toEqual([])
  }
})
