import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocketServer, type WebSocket } from 'ws'
import type { z } from 'zod'
import { STREAM_FRAME } from '../node/frame'
import { createGateway, type Gateway, validateGateway } from '../node/adapters'
import { nodeSurface } from '../node/surface'
import { makeSensor } from '../src/render/sensor'
import { Session } from '../src/core/runner'
import { center } from '../src/core/engine'
import { summarize } from '../src/core/metrics'
import { collection, verify, verifyEpisode } from '../src/core/record'
import { decisions, inspectFrames } from '../src/core/decisions'
import { DEFAULT_ENV, TEAMS, FREE } from '../src/core/spec'

type Frame = z.infer<typeof STREAM_FRAME>
const cfg: Gateway = {
  endpoint: 'ws://127.0.0.1:17632/live',
  info: { kind: 'stream', name: 'Stream test', version: '1' },
}
const settings = { task: 'redirect', seed: 396, pace: 'standard' } as const
const env = { ...DEFAULT_ENV, clock: 'wall' as const, delayMs: 0, intervalMs: 100 }
const sensor = () => makeSensor(nodeSurface)
async function endpoint(t: TestContext, callback: (s: WebSocket, f: Frame) => void) {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  t.after(() => {
    for (const s of server.clients) s.terminate()
    server.close()
  })
  server.on('connection', (s, req) => {
    assert.equal(req.headers.authorization, 'Bearer stream-test-key')
    s.on('message', (data) => callback(s, STREAM_FRAME.parse(JSON.parse(data.toString()))))
  })
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Expected local server')
  return createGateway({
    ...cfg,
    endpoint: 'ws://127.0.0.1:' + address.port + '/live',
    token: 'stream-test-key',
  })
}
test('a live frame carries a new operator instruction during an unfinished decision', async (t) => {
  const frames: Frame[] = []
  let session: Session
  const agent = await endpoint(t, (ws, f) => {
    frames.push(f)
    if (frames.length === 1) {
      session.steer(TEAMS.find((team) => team !== session.trial.route)!)
    } else if (f.instruction !== frames[0]!.instruction) {
      const tile = session.trial.widgets().find((w) => w.label === session.trial.route)!
      ws.send(
        JSON.stringify({
          turn: f.turn,
          frameMs: f.elapsedMs,
          actions: [{ type: 'click', ...center(tile) }],
          usage: FREE,
        }),
      )
    }
  })
  session = new Session({ settings, env, agent, sensor: sensor(), onInput: () => session.cancel() })
  const ep = await session.run()
  verifyEpisode(ep)
  assert.equal(ep.metrics.correct, 1)
  assert.equal(ep.calls.length, 1)
  assert.ok(frames.length >= 2)
  const c = ep.calls[0]!
  assert.equal(c.frames?.[0], frames[0]!.elapsedMs)
  assert.ok(c.capturedAt >= c.frames![0]! + 100)
  const diag = inspectFrames(ep, decisions(ep)[0]!)
  assert.equal(diag.captured.route, session.trial.route)
  assert.equal(diag.captured.now, c.capturedAt)
  const stats = summarize([ep.metrics], ep.calls)
  assert.ok(stats.decisionP50! > stats.frameAgeP50!)
  assert.equal(stats.frameCount, c.frames?.length)
  const spoof = structuredClone(ep)
  spoof.calls[0]!.capturedAt++
  assert.throws(() => verify(collection([spoof])), /camera frame/)
  const compressed = structuredClone(ep)
  compressed.calls[0]!.frames![0] = compressed.calls[0]!.frames![1]! - 50
  assert.throws(() => verify(collection([compressed])), /camera frame/)
  const omitted = structuredClone(ep)
  delete omitted.calls[0]!.frames
  assert.throws(() => verify(collection([omitted])), /Frame log/)
})
test('a fabricated frame ID never executes an action', async (t) => {
  const agent = await endpoint(t, (ws, f) =>
    ws.send(
      JSON.stringify({ turn: f.turn, frameMs: 75000, actions: [{ type: 'click', x: 12, y: 30 }] }),
    ),
  )
  const ep = await new Session({ agent, settings, env, sensor: sensor() }).run()
  assert.equal(ep.metrics.reason, 'agent_error')
  assert.equal(ep.metrics.attempts, 0)
  verifyEpisode(ep)
})
test('a stale socket reply from the previous turn is ignored and the call limit still applies', async (t) => {
  let prev = ''
  const agent = await endpoint(t, (ws, f) => {
    if (prev) ws.send(prev)
    prev = JSON.stringify({
      turn: f.turn,
      frameMs: f.elapsedMs,
      actions: [{ type: 'wait', ms: 30 }],
    })
    ws.send(prev)
  })
  const ep = await new Session({
    agent,
    settings,
    env: { ...env, callLimit: 2 },
    sensor: sensor(),
  }).run()
  assert.equal(ep.calls.length, 2)
  assert.equal(ep.metrics.reason, 'call_limit')
  verifyEpisode(ep)
})
test('cancelling a pending camera turn stops capture and closes its socket', async (t) => {
  let session: Session
  let done: Promise<unknown> | undefined
  const agent = await endpoint(t, (ws) => {
    done = once(ws, 'close')
    session.cancel('lost_focus')
  })
  session = new Session({ agent, settings, env, sensor: sensor() })
  const ep = await session.run()
  assert.equal(ep.metrics.reason, 'lost_focus')
  assert.equal(ep.calls[0]!.actions.length, 0)
  await done
  verifyEpisode(ep)
})
test('streams require wall time and a supported endpoint', () => {
  const agent = createGateway(cfg)
  assert.throws(
    () => new Session({ agent, env: DEFAULT_ENV, sensor: sensor(), settings }),
    /wall time/,
  )
  assert.throws(() => validateGateway({ ...cfg, endpoint: 'ws://example.org/' }), /WSS/)
  assert.throws(() => validateGateway({ ...cfg, endpoint: 'http://127.0.0.1/' }))
  assert.throws(() => validateGateway({ ...cfg, endpoint: 'wss://example.org/?token=test' }))
  assert.doesNotThrow(() => validateGateway({ ...cfg, endpoint: 'wss://example.org/act' }))
})
