import { test, expect } from '@playwright/test'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { serveExample } from '../examples/stream'
import { makeBridge } from '../node/bridge'
import { readGateways } from '../node/config'
import { parseEvidence } from '../src/core/record'

test('the local arena streams frames, preserves frame references and releases the connection', async ({
  page,
}) => {
  const upstream = serveExample(0)
  await once(upstream, 'listening')
  const gateway = readGateways('examples/stream.json').get('latest')!
  const endpoint = upstream.address()
  if (!endpoint || typeof endpoint === 'string') throw new Error('No test controller')
  gateway.endpoint = 'ws://127.0.0.1:' + endpoint.port + '/latest'
  const site = makeBridge(new Map([['latest', gateway]]))
  try {
    site.listen(0, '127.0.0.1')
    await once(site, 'listening')
    const address = site.address()
    if (!address || typeof address === 'string') throw new Error('No bridge')
    await page.goto('http://127.0.0.1:' + address.port + '/#/arena')
    await page.getByRole('combobox', { name: 'Match mode' }).selectOption('single')
    await page.getByRole('combobox', { name: 'Agent A' }).selectOption('latest')
    await page.getByRole('button', { name: 'Start match' }).click()
    await expect(page.locator('.state-running')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Run again' })).toBeVisible({ timeout: 17000 })
    const file = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export JSON' }).click()
    const evidence = parseEvidence(readFileSync(await (await file).path(), 'utf8')).episodes[0]!
    expect(evidence.agent.kind).toBe('stream')
    expect(evidence.metrics.reason).not.toBe('agent_error')
    expect(
      evidence.calls.some((c) => c.frames!.length > 1 && c.capturedAt > c.frames![0]!),
    ).toBeTruthy()
    await expect.poll(() => upstream.clients.size).toBe(0)
  } finally {
    site.closeAllConnections()
    site.close()
    for (const s of upstream.clients) s.terminate()
    upstream.close()
  }
})
