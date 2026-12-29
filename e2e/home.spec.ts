import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { TASKS, TASK_INFO } from '../src/core/spec'

test('home title follows the selected language across reloads', async ({ page }) => {
  await page.goto('/')
  const en = 'DiveBench · The arena for real-time computer-use agents.'
  const zh = 'DiveBench · 实时电脑操控智能体竞技场'
  await expect(page).toHaveTitle(en)
  await page.getByRole('button', { name: '中文' }).click()
  await expect(page).toHaveTitle(zh)
  await page.reload()
  await expect(page).toHaveTitle(zh)
  await page.getByRole('button', { name: /Switch to English/ }).click()
  await expect(page).toHaveTitle(en)
})

test('the home page shows the current package version in its footer', async ({ page }) => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  await page.goto('/')
  const version = page.locator('footer').getByText('DiveBench v' + pkg.version, { exact: true })
  await expect(version).toBeVisible()
})

test('visitors can copy the deploy prompt before task fonts arrive', async ({ page }) => {
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/*.woff2', async (route) => {
    await pending
    await route.continue()
  })
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value
        },
      },
    }),
  )
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.hero-content h1')).toBeVisible()
    await expect(page.locator('.hero-demo img')).toBeVisible()
    await expect(page.locator('.demo-deck canvas')).toHaveCount(0)
    await page.getByRole('button', { name: 'Copy deploy prompt' }).click()
    await expect(page.locator('body')).toHaveAttribute('data-copied', /npm start/)
  } finally {
    release()
  }
  await expect(page.locator('.demo-deck canvas').first()).toBeVisible()
})

test('the home demo seeks into both measured lanes at the selected millisecond', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Pause demo' }).click()
  const slider = page.getByRole('slider', { name: 'Demo position' })
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  await slider.press('ArrowRight')
  await expect(slider).toHaveValue('1')
  await page.getByRole('button', { name: 'Restart demo' }).click()
  await expect(slider).not.toHaveValue('0')
  await page.getByRole('button', { name: 'Pause demo' }).click()
  const at = await slider.inputValue()
  await page.getByRole('link', { name: 'Inspect replay' }).click()
  await expect(page.locator('.page-heading')).toContainText('First frame vs Latest frame')
  await expect(page.locator('.page-heading')).toContainText('9638')
  await expect(page.getByRole('slider', { name: 'Replay position' })).toHaveValue(at)
  await page.getByRole('link', { name: 'DiveBench', exact: true }).click()
  await expect(page.locator('.home-finding')).toContainText('4.25×')
  await page.getByRole('link', { name: 'Compare all six races' }).click()
  await expect(page.locator('.replay-row')).toHaveCount(6)
})

test('each preview opens its task, with a separate timestamped example', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Play demo' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Demo position' })).toHaveValue('9170')
  await expect(page.locator('.home-bar b')).toHaveText(['4/30', '17/30'])
  for (const task of TASKS) {
    const name = TASK_INFO[task].title
    const button = page.locator('.scene-choice').getByRole('button', { name })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('link', { name: 'Watch example' })).toHaveAttribute(
      'href',
      new RegExp('^#/replays/stream/' + task + '-9638-.+&at=[0-9]+$'),
    )
    await page.getByRole('link', { name: 'Try this task' }).click()
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.getByRole('link', { name: 'DiveBench', exact: true }).click()
  }
  await page.getByRole('link', { name: 'Watch example' }).click()
  await expect(page.getByRole('slider', { name: 'Replay position' })).toHaveValue('1575')
})

test('deployment copy matches the one-line prompts and commands in both READMEs', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value
        },
      },
    })
  })
  await page.goto('/')
  for (const lang of ['en', 'zh']) {
    if (lang === 'zh') await page.getByRole('button', { name: '中文' }).click()
    const readme = readFileSync(lang === 'en' ? 'README.md' : 'README.zh-CN.md', 'utf8').replaceAll(
      '\r',
      '',
    )
    const prompt = readme.split('```text\n')[1]!.split('\n')[0]!
    const commands = readme.split('```sh\n')[1]!.split('\n```')[0]!
    expect(prompt.length).toBeLessThan(90)
    expect(commands.split('\n')).toHaveLength(3)
    await page.locator('.deploy-copy').click()
    await expect(page.locator('body')).toHaveAttribute('data-copied', prompt)
    await expect(page.locator('.deploy-steps code')).toHaveText([prompt, commands])
    await page.locator('.deploy-steps button').last().click()
    await expect(page.locator('body')).toHaveAttribute('data-copied', commands)
    await page.locator('nav a[href="#/guide"]').first().click()
    await expect(page.locator('article code').first()).toHaveText(prompt)
    await page.locator('.brand').click()
  }
})

test('a missing recording or clipboard does not block setup or a local race', async ({ page }) => {
  await page.route('**/data/stream.json', (r) => r.fulfill({ json: {} }))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  await page.goto('/')
  await expect(page.locator('.demo-pending')).toContainText('Replay unavailable')
  await expect(page.locator('.home-finding')).toHaveCount(0)
  await page.getByRole('button', { name: 'Copy deploy prompt' }).click()
  await expect(page.locator('.deploy-steps code').first()).toBeInViewport()
  await page.getByRole('link', { name: 'Open arena' }).click()
  await expect(page.getByRole('button', { name: 'Start match' })).toBeEnabled()
})

test('three real-model highlights link to their matching results and first miss', async ({
  page,
}) => {
  await page.goto('/')
  const cases = page.locator('.home-paths a')
  await expect(cases.locator('strong')).toHaveText(['1 → 22 / 72', '4 → 12 / 12', '249 misses'])
  await cases.nth(0).click()
  await expect(page.locator('.rate-bar strong')).toHaveText(['22 / 72', '1 / 72'])
  await page.locator('.brand').click()
  await cases.nth(1).click()
  await expect(page.getByRole('combobox', { name: 'Replay seed' })).toHaveValue('7166')
  await expect(page.locator('.menu-sample dd').first()).toHaveText('4/12')
  await expect(page.locator('.menu-sample').last().locator('dd').first()).toHaveText('12/12')
  await page.locator('.brand').click()
  await cases.nth(2).click()
  await expect(page.getByRole('slider', { name: 'Replay position' })).toHaveValue('3838')
  await page.getByRole('button', { name: /Decision inspector/ }).click()
  await expect(page.locator('.repeat-notice')).toContainText('249')
})

test('home layout adapts to narrow and wide displays in both languages', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('.home-scenes')).toBeVisible()
  for (const lang of ['en', 'zh']) {
    if (lang === 'zh') await page.getByRole('button', { name: '中文' }).click()
    for (const width of [320, 360, 390, 580, 768, 855, 961, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate(() => document.fonts.ready)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
        lang + ' ' + width,
      ).toBeLessThanOrEqual(0)
      expect(
        await page
          .locator('.topbar nav a, .topbar .gh, .demo-deck, .home-scenes, .deploy-steps')
          .evaluateAll((nodes) =>
            nodes
              .filter((el) => el.getBoundingClientRect().right > document.body.clientWidth + 0.5)
              .map((el) => el.className),
          ),
        lang + ' ' + width,
      ).toEqual([])
      expect(
        await page
          .locator('.demo-deck,.deploy-steps code,.hero-content')
          .evaluateAll((nodes) =>
            nodes.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
          ),
        lang + ' ' + width,
      ).toEqual([])
    }
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      result.violations.map((v) => [v.id, v.nodes[0]?.target, v.nodes[0]?.failureSummary]),
    ).toEqual([])
  }
})
