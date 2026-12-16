import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const engine = process.env.DIVEBENCH_BROWSER ?? 'chromium'
if (engine !== 'chromium' && engine !== 'webkit' && engine !== 'firefox')
  throw new Error('DIVEBENCH_BROWSER must be chromium, webkit or firefox')
const useEdge =
  engine === 'chromium' &&
  process.platform === 'win32' &&
  existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')
const url = 'http://127.0.0.1:17442/'
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 45000,
  expect: { timeout: 12000 },
  retries: 0,
  use: {
    baseURL: url,
    locale: 'en-US',
    headless: true,
    browserName: engine,
    channel: useEdge ? 'msedge' : undefined,
    launchOptions: engine === 'chromium' ? { args: ['--disable-gpu'] } : {},
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node --import tsx node/server.ts --port 17442',
    url,
    timeout: 30000,
    reuseExistingServer: false,
  },
})
