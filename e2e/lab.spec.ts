import { test, expect } from '@playwright/test'
import { DELAYS } from '../src/core/latency'

test('the lab exposes measured points, stable links and comparable replays', async ({ page }) => {
  await page.goto('/#/lab')
  const points = page.locator('.curve button')
  await expect(points).toHaveCount(DELAYS.length)
  await expect(page.locator('.lab-detail h2')).toHaveText('200 ms')
  await page.getByRole('button', { name: /^0 ms ·/ }).click()
  await expect(page.locator('.policy strong')).toHaveText(['100%', '100%'])
  await page.getByRole('button', { name: 'Completed runs' }).click()
  await page.getByRole('button', { name: /^200 ms ·/ }).click()
  await expect(page.locator('.policy strong')).toHaveText(['100%', '15%'])
  await page.getByRole('combobox', { name: 'Replay seed' }).selectOption('817')
  await expect(page).toHaveURL(/delay=200&seed=817/)
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Replay seed' })).toHaveValue('817')
  await page.getByRole('button', { name: 'Inspect pair' }).click()
  await expect(page.locator('.lab-replay .proof-ok')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play replay' })).toBeVisible()
  await page.getByRole('button', { name: /Decision inspector/ }).click()
  await page.locator('.inspector .segments button').last().click()
  await expect(page.locator('.inspect-frames canvas')).toHaveCount(2)
  await page.getByRole('button', { name: /^400 ms ·/ }).click()
  await expect(page.locator('.lab-replay')).toHaveCount(0)
})
test('a corrupted latency trace cannot produce a verified replay', async ({ page }) => {
  await page.route('**/data/latency/200.json', (route) =>
    route.fulfill({ status: 200, body: '{}', contentType: 'application/json' }),
  )
  await page.goto('/#/lab')
  await page.getByRole('button', { name: 'Inspect pair' }).click()
  await expect(page.getByRole('alert')).toHaveText('Could not verify this point.')
  await expect(page.locator('.lab-replay')).toHaveCount(0)
})
test('the leaderboard never marks the next cohort verified after navigation', async ({ page }) => {
  await page.goto('/#/leaderboard')
  const tabs = page.locator('.track-tabs a')
  await expect(tabs.first()).toBeVisible()
  expect(await tabs.count()).toBeGreaterThan(1)
  for (const tab of await tabs.all()) {
    await tab.click()
    const button = page.getByRole('button', { name: 'Verify locally' })
    await expect(button).toBeVisible()
    await button.click()
    await expect(page.getByRole('button', { name: 'Verified' })).toBeVisible({ timeout: 20000 })
  }
})
