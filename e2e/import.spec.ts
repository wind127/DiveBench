import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { collection, type Episode } from '../src/core/record'

function sample(name: string, delay: number) {
  const { episodes } = JSON.parse(
    readFileSync('public/data/latency/' + delay + '.json', 'utf8'),
  ) as { episodes: Episode[] }
  return {
    name: name + '.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify(collection(episodes.filter((e) => e.agent.name === name).slice(0, 3))),
    ),
  }
}
test('multiple private files can be ranked and paired without a network submission', async ({
  page,
}) => {
  const writes: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET') writes.push(req.url())
  })
  await page.goto('/#/leaderboard')
  await page
    .locator('input[type=file]')
    .setInputFiles([sample('Pixel', 200), sample('Vector', 200)])
  await expect(page.getByRole('heading', { name: 'Local comparison' })).toBeVisible()
  await expect(page.locator('.results-table tbody tr')).toHaveCount(2)
  await expect(page.locator('.board-meta')).toContainText('6 trials')
  await expect(
    page.getByRole('combobox', { name: 'Filter by task' }).locator('option'),
  ).toHaveCount(2)
  await page.locator('.results-table tbody a').first().click()
  await page.getByRole('combobox', { name: 'Compare with' }).selectOption('Pixel')
  await expect(page.locator('.replay-row')).toHaveCount(3)
  await page.locator('.replay-row').first().click()
  await expect(page.locator('.page-heading')).toContainText('Vector vs Pixel')
  await expect(page.getByRole('button', { name: 'Play replay' })).toBeVisible()
  expect(writes).toEqual([])
})
test('different delays remain replayable but cannot be pooled into one ranking', async ({
  page,
}) => {
  await page.goto('/#/leaderboard/import')
  await page.locator('input[type=file]').setInputFiles([sample('Pixel', 80), sample('Vector', 200)])
  await expect(page.getByRole('alert')).toContainText('cannot be ranked together')
  await expect(page.locator('.results-table')).toHaveCount(0)
  await page.getByRole('link', { name: 'Inspect traces' }).click()
  await expect(page.locator('.replay-row')).toHaveCount(6)
})
test('a public replay can pair either of the other agents on the same seed', async ({ page }) => {
  await page.goto('/#/replays/reference?agent=Anchor&task=redirect')
  await page.getByRole('combobox', { name: 'Compare with' }).selectOption('Vector')
  await page.locator('.replay-row').first().click()
  await expect(page.locator('.page-heading')).toContainText('Anchor vs Vector')
  await expect(page.getByRole('combobox', { name: 'Viewpoint' }).locator('option')).toHaveCount(3)
  await page.reload()
  await expect(page.locator('.page-heading')).toContainText('Anchor vs Vector')
})
