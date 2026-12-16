import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

test('a local import cannot inadvertently pool JSON-only and constrained scores', async ({
  page,
}) => {
  await page.goto('/#/leaderboard/import')
  await page
    .locator('input[type=file]')
    .setInputFiles(['public/data/realtime.json', 'public/data/json.json'])
  await expect(page.getByRole('alert')).toContainText('different suites')
  await expect(page.locator('.results-table')).toHaveCount(0)
  await page.locator('input[type=file]').setInputFiles('public/data/stream.json')
  await expect(page.locator('.results-table tbody tr')).toHaveCount(2)
  const file = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export comparison' }).click()
  const data = JSON.parse(readFileSync(await (await file).path(), 'utf8'))
  expect(data.suite).toBe('stream')
  expect(data.episodes).toHaveLength(72)
})
test('interruption timing can be inspected without conflating cue and decision time', async ({
  page,
}) => {
  await page.goto('/#/leaderboard/stream')
  const block = page.locator('.response-time')
  await expect(block).toBeVisible()
  await block.getByRole('button', { name: 'Interruptions' }).click()
  await expect(block.locator('.response-lag')).toContainText('18 / 18')
  await expect(block.locator('.split-keys span')).toHaveCount(3)
  await page.getByRole('combobox', { name: 'Filter by task' }).selectOption('redirect')
  await block.getByRole('button', { name: 'Interruptions' }).click()
  await expect(block.locator('.response-lag')).toContainText('12 / 12')
  await expect(page.locator('.task-bar[aria-current]')).toContainText('Live instructions')
  const before = await block.locator('.split-total strong').innerText()
  await page
    .getByRole('button', { name: /First frame/ })
    .first()
    .click()
  await block.getByRole('button', { name: 'Interruptions' }).click()
  await expect(block.locator('.split-total strong')).not.toHaveText(before)
  await expect(page.locator('.paired-deltas a')).toHaveCount(1)
  await page.locator('.paired-deltas a').click()
  await expect(page.getByRole('combobox', { name: 'Compare with' })).toHaveValue('Latest frame')
  await expect(page.getByRole('combobox', { name: 'Task filter' })).toHaveValue('redirect')
  await expect(page.locator('.replay-row').first()).toBeVisible()
})
