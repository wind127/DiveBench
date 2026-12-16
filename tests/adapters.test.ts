import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import { once } from 'node:events'
import { loadImage, createCanvas } from '@napi-rs/canvas'
import { nodeSurface } from '../node/surface'
import { makeSensor } from '../src/render/sensor'
import {
  createGateway,
  type Gateway,
  validateGateway,
  wireFrame,
  computerActions,
  responsesBody,
  chatAction,
  chatBody,
  actionSchema,
  charge,
} from '../node/adapters'
import { Trial } from '../src/core/engine'
import { TASKS, VERSION } from '../src/core/spec'
import { EndSession, InvalidAction } from '../src/agents/protocol'
import { Session } from '../src/core/runner'
import { DEFAULT_ENV } from '../src/core/spec'
import { verifyEpisode } from '../src/core/record'

const sensor = makeSensor(nodeSurface)
const frame = () => sensor(new Trial({ task: 'tracking', seed: 102, pace: 'standard' }))
const local: Gateway = {
  info: { kind: 'http', name: 'Example', version: '1' },
  endpoint: 'http://127.0.0.1:17630/act',
}
async function listen(server: Server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No TCP listener')
  return 'http://127.0.0.1:' + address.port
}

test('schema decoding constrains only the wire format while preserving the prompt', () => {
  const f = frame()
  const cfg: Gateway = {
    ...local,
    info: { kind: 'chat', name: 'Sample', version: '1' },
    model: 'Test',
    normalized: true,
  }
  const simple = chatBody(f, { ...cfg, jsonMode: true }, [])
  const strict = chatBody(f, { ...cfg, jsonMode: 'schema' }, [])
  assert.deepEqual(simple.messages, strict.messages)
  assert.ok('response_format' in simple && 'response_format' in strict)
  assert.deepEqual(simple.response_format, { type: 'json_object' })
  assert.deepEqual(strict.response_format, {
    type: 'json_schema',
    json_schema: { name: 'divebench_action', strict: true, schema: actionSchema(true) },
  })
  const shape = actionSchema(false).oneOf[0]!
  assert.deepEqual(shape.required, ['type', 'x', 'y'])
  assert.equal(shape.additionalProperties, false)
  assert.deepEqual(shape.properties.y, { type: 'integer', minimum: 0, maximum: 539 })
})

test('fast PNG roundtrips every RGBA pixel for all six task types', async () => {
  for (const task of TASKS) {
    const f = sensor(new Trial({ task, seed: 80, pace: 'standard' }))
    const img = await loadImage(Buffer.from(f.png().split(',')[1]!, 'base64'))
    const c = createCanvas(960, 540).getContext('2d')
    c.drawImage(img, 0, 0)
    assert.ok(
      Buffer.from(c.getImageData(0, 0, 960, 540).data).equals(Buffer.from(f.pixels())),
      task,
    )
  }
})
test('the wire observation exposes only screen, visible instruction, elapsed time and session metadata', () => {
  const body = wireFrame(frame(), 's')
  assert.deepEqual(
    Object.keys(body).sort(),
    ['protocol', 'session', 'width', 'height', 'elapsedMs', 'instruction', 'image'].sort(),
  )
  assert.equal(body.protocol, VERSION)
  assert.equal(body.session, 's')
  assert.match(body.image, /^data:image\/png;base64,/)
})
test('credential boundaries reject unencrypted remote URLs and non-OpenAI origins for OpenAI keys', () => {
  assert.throws(() => validateGateway({ ...local, endpoint: 'http://example.com/' }), /HTTPS/)
  assert.throws(() => validateGateway({ ...local, endpoint: 'https://a:b@example.com/' }))
  assert.throws(
    () => validateGateway({ ...local, info: { ...local.info, kind: 'openai' }, token: 'test' }),
    /OPENAI_API_KEY/,
  )
  assert.doesNotThrow(() => validateGateway(local))
})
test('HTTP agent executes a bounded POST and returns a decision without accessing hidden state', async (t) => {
  const sessions = new Set<string>()
  const mock = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    sessions.add(body.session)
    res.end(JSON.stringify({ actions: [{ type: 'click', x: body.width - 1, y: body.height - 1 }] }))
  })
  t.after(() => mock.close())
  const agent = createGateway({ ...local, endpoint: await listen(mock) })
  for (let i = 0; i < 2; i++) {
    const result = await agent.decide(frame(), new AbortController().signal)
    assert.deepEqual(result.actions, [{ type: 'click', x: 959, y: 539 }])
  }
  assert.equal(sessions.size, 1)
})
test('unknown prices stay unknown and decimal token rates are per million', () => {
  assert.deepEqual(charge({ input_tokens: 100, output_tokens: 25 }, local), {
    inputTokens: 100,
    outputTokens: 25,
    usd: null,
  })
  assert.deepEqual(
    charge(
      { prompt_tokens: 100, completion_tokens: 25 },
      { ...local, prices: { input: 2, output: 8 } },
    ),
    { inputTokens: 100, outputTokens: 25, usd: 0.0004 },
  )
  assert.equal(charge({}, local).usd, null)
})
test('Responses request and mapped actions follow the computer tool contract', () => {
  const f = frame()
  const first = responsesBody(f, 'test')
  assert.deepEqual(first.tools, [{ type: 'computer' }])
  assert.match(JSON.stringify(first.input), /input_image/)
  const next = responsesBody(f, 'test', { id: 'previous', callId: 'c1' })
  assert.equal(next.previous_response_id, 'previous')
  assert.match(JSON.stringify(next.input), /computer_call_output/)
  assert.match(JSON.stringify(next.input), /computer_screenshot/)
  assert.deepEqual(
    computerActions([
      { type: 'click', button: 'left', x: 100, y: 130 },
      { type: 'type', text: '1234' },
      { type: 'keypress', keys: ['ENTER'] },
      {
        type: 'drag',
        path: [
          { x: 10, y: 20 },
          { x: 90, y: 80 },
        ],
      },
    ]),
    [
      { type: 'click', x: 100, y: 130 },
      { type: 'text', text: '1234' },
      { type: 'key', key: 'Enter' },
      {
        type: 'drag',
        path: [
          { x: 10, y: 20 },
          { x: 90, y: 80 },
        ],
      },
    ],
  )
  for (const a of [
    { type: 'click', button: 'right', x: 4, y: 5 },
    { type: 'move', x: 5000, y: 1 },
    { type: 'keypress', keys: ['Meta', 'Q'] },
    { type: 'screenshot', keys: ['ALT'] },
    { type: 'type', text: 'other' },
    { type: 'invalid' },
  ])
    assert.throws(() => computerActions([a]))
})
test('the OpenAI loop continues with the correct call id and stops on pending safety checks', async (t) => {
  let count = 0
  const mock = t.mock.method(globalThis, 'fetch', async (_url: unknown, opts: RequestInit) => {
    const body = JSON.parse(String(opts.body))
    if (++count === 2) {
      assert.equal(body.previous_response_id, 'r1')
      assert.equal(body.input[0].call_id, 'c1')
    }
    return Response.json({
      id: 'r1',
      output: [
        {
          type: 'computer_call',
          call_id: 'c1',
          actions: [{ type: 'wait' }],
          pending_safety_checks: count === 2 ? [{ id: 'check' }] : [],
        },
      ],
      usage: { input_tokens: 40, output_tokens: 18 },
    })
  })
  const agent = createGateway({
    info: { ...local.info, kind: 'openai' },
    model: 'test',
    token: 'mock',
    endpoint: 'https://api.openai.com/v1/responses',
  })
  const f = frame()
  assert.deepEqual((await agent.decide(f, new AbortController().signal)).actions, [
    { type: 'wait', ms: 300 },
  ])
  await assert.rejects(async () => agent.decide(f, new AbortController().signal), EndSession)
  assert.equal(mock.mock.callCount(), 2)
})
test('invalid provider actions fail but retain known charges and never store raw output', async (t) => {
  const config: Gateway = {
    ...local,
    info: { ...local.info, kind: 'chat' },
    model: 'test',
    prices: { input: 1, output: 5 },
  }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      choices: [{ message: { content: 'raw invalid answer' } }],
      usage: { prompt_tokens: 800, completion_tokens: 20 },
    }),
  )
  const agent = createGateway(config)
  await assert.rejects(
    async () => agent.decide(frame(), new AbortController().signal),
    InvalidAction,
  )
  const ep = await new Session({
    settings: { task: 'menu', seed: 42, pace: 'standard' },
    agent,
    sensor,
    env: { ...DEFAULT_ENV, clock: 'wall' },
  }).run()
  assert.equal(ep.metrics.reason, 'agent_error')
  assert.deepEqual(ep.metrics.cost, { inputTokens: 800, outputTokens: 20, usd: 0.0009 })
  assert.equal(JSON.stringify(ep).includes('raw invalid answer'), false)
  verifyEpisode(ep)
  assert.equal(charge({ prompt_tokens: 1e15, completion_tokens: 1 }, config).usd, null)
})
test('normalized chat coordinates map endpoints exactly and reject out-of-range values', () => {
  assert.deepEqual(chatAction('{"type":"click","x":0,"y":1000}', true), {
    type: 'click',
    x: 0,
    y: 539,
  })
  assert.deepEqual(
    chatAction('{"type":"drag","from":{"x":0,"y":0},"to":{"x":1000,"y":1000}}', true),
    {
      type: 'drag',
      path: [
        { x: 0, y: 0 },
        { x: 959, y: 539 },
      ],
    },
  )
  assert.throws(() => chatAction('{"type":"click","x":1001,"y":300}', true))
  assert.throws(() => chatAction('{"type":"steer","team":"Coral"}', false))
  assert.throws(() => chatAction('I tapped the button', false))
})
