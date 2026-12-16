import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { csvReport } from '../src/core/csv'
import { parseEvidence } from '../src/core/record'

test('downloaded table matches CLI output, including active task filters and local files', async ({
  page,
}) => {
  const original = 'public/data/stream.json'
  const { episodes, suite } = parseEvidence(readFileSync(original, 'utf8'))
  await page.goto('/#/leaderboard/stream')
  const trigger = page.getByRole('button', { name: 'Export CSV' })
  const save = async (label: string) => {
    const pending = page.waitForEvent('download')
    await trigger.click()
    const file = await pending
    expect(file.suggestedFilename()).toBe('divebench-' + label + '.csv')
    return readFileSync(await file.path(), 'utf8')
  }
  expect(await save('stream-all')).toBe(csvReport(episodes, suite) + '\n')
  await expect(page.getByRole('button', { name: 'Verified' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Filter by task' }).selectOption('popup')
  const popup = episodes.filter((e) => e.settings.task === 'popup')
  await expect(page.locator('.board-meta')).toContainText(popup.length + ' trials')
  expect(await save('stream-popup')).toBe(csvReport(popup, suite) + '\n')
  await page.locator('input[type=file]').first().setInputFiles(original)
  await expect(page.getByRole('heading', { name: 'Local comparison' })).toBeVisible()
  expect(await save('import-all')).toBe(csvReport(episodes, suite) + '\n')
})

test('inconsistent raw evidence blocks a public CSV export', async ({ page }) => {
  let downloaded = false
  page.on('download', () => {
    downloaded = true
  })
  await page.route('**/data/stream.json', (route) => route.fulfill({ json: {} }))
  await page.goto('/#/leaderboard/stream')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  await expect(page.getByText('Could not export verified results.')).toBeVisible()
  expect(downloaded).toBe(false)
})
