import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { makeBridge } from '../node/bridge'
import { type Gateway } from '../node/adapters'
import { readGateways } from '../node/config'

async function listen(server: Server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Invalid address')
  return 'http://127.0.0.1:' + address.port
}

test('bridge only routes same-origin screenshots to configured agents and keeps keys server-side', async (t) => {
  const seen: unknown[] = []
  const upstream = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    seen.push({
      auth: req.headers.authorization,
      payload: JSON.parse(Buffer.concat(chunks).toString()),
    })
    res.end(JSON.stringify({ actions: [{ type: 'wait', ms: 90 }] }))
  })
  t.after(() => upstream.close())
  const config: Gateway = {
    endpoint: await listen(upstream),
    info: { name: 'Demo', kind: 'http', version: '1' },
    token: 'unpublished-test-token',
  }
  const server = makeBridge(new Map([['mock', config]]), resolve('.'))
  t.after(() => server.close())
  const site = await listen(server)
  const html = await (await fetch(site)).text()
  const token = html.match(/name="divebench-bridge" content="([a-f0-9]+)"/)?.[1]
  assert.ok(token)
  assert.equal((await fetch(site + '/api/agents')).status, 403)
  const headers = { 'Content-Type': 'application/json', 'x-divebench-token': token, origin: site }
  const list = await (await fetch(site + '/api/agents', { headers })).json()
  assert.deepEqual(list, [{ key: 'mock', info: config.info }])
  const frame = {
    key: 'mock',
    session: randomUUID(),
    elapsedMs: 100,
    instruction: 'Click the target.',
    image: 'data:image/png;base64,iVBORw0KGg==',
  }
  const body = JSON.stringify(frame)
  assert.equal(
    (
      await fetch(site + '/api/act', {
        method: 'POST',
        headers: { ...headers, origin: 'https://example.com' },
        body,
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await fetch(site + '/api/act', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...frame, endpoint: 'https://example.com' }),
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await fetch(site + '/api/act', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...frame, key: 'unknown' }),
      })
    ).status,
    404,
  )
  assert.equal(seen.length, 0)
  const ok = await fetch(site + '/api/act', { method: 'POST', headers, body })
  assert.deepEqual(await ok.json(), { actions: [{ type: 'wait', ms: 90 }] })
  assert.equal(seen.length, 1)
  assert.equal((seen[0] as { auth: string }).auth, 'Bearer unpublished-test-token')
  assert.equal((await fetch(site + '/%2e%2e%2funknown.json')).status, 404)
  assert.equal((await fetch(site + '/node/server.ts')).status, 404)
})

test('shipped local configs have explicit model names, endpoints and prices', () => {
  for (const key of ['qwen', 'owl', 'venus']) {
    const cfg = readGateways('examples/' + key + '.json').get(key)!
    assert.equal(cfg.info.kind, 'chat')
    assert.ok(cfg.model)
    assert.equal(cfg.normalized, true)
    assert.equal(cfg.prices?.output, 0)
    assert.equal(new URL(cfg.endpoint).hostname, '127.0.0.1')
  }
  assert.equal(readGateways('examples/http.json').get('remote')?.info.kind, 'http')
})
