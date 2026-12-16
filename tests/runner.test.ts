import test from 'node:test'
import assert from 'node:assert/strict'
import { nodeSurface } from '../node/surface'
import { createPilot, trainReader, readButtons, locateSignal } from '../src/agents/vision'
import { type Agent } from '../src/agents/protocol'
import { Trial, center } from '../src/core/engine'
import { Session, virtualClock } from '../src/core/runner'
import { expand } from '../src/core/commands'
import { type Settings, TASKS, DEFAULT_ENV, type Task, type Command, FREE } from '../src/core/spec'
import {
  collection,
  rank,
  verify,
  verifyEpisode,
  assertComparable,
  paired,
  record,
} from '../src/core/record'
import { measure, summarize, quantile, bootstrap } from '../src/core/metrics'
import { makeSensor } from '../src/render/sensor'

const reader = trainReader(nodeSurface)
const sensor = makeSensor(nodeSurface)
const settings = (task: Task, seed = 42): Settings => ({ task, seed, pace: 'standard' })
const run = (task: Task = 'menu', name: 'vector' | 'pixel' | 'anchor' = 'vector', seed = 42) =>
  new Session({
    agent: createPilot(name, reader, 200),
    settings: settings(task, seed),
    sensor,
    env: DEFAULT_ENV,
  }).run()
const simple = (decide: Agent['decide']): Agent => ({
  info: { name: 'Test', version: '1', kind: 'vision' },
  decide,
})

test('pixel input has no verifier state, target center is recovered from the raster', () => {
  const t = new Trial(settings('tracking'))
  const obs = sensor(t)
  assert.deepEqual(Object.keys(obs).sort(), [
    'elapsedMs',
    'height',
    'instruction',
    'pixels',
    'png',
    'width',
  ])
  assert.match(obs.png(), /^data:image\/png;base64,iVBOR/)
  assert.equal(obs.pixels().length, 4 * 960 * 540)
  assert.deepEqual(locateSignal(obs), { x: t.target.x, y: t.target.y })
  const t2 = new Trial(settings('menu'))
  t2.menuLevel = 2
  assert.deepEqual(
    readButtons(sensor(t2), reader)
      .map((b) => b.label)
      .sort(),
    t2
      .widgets()
      .map((b) => b.label)
      .sort(),
  )
})
test('visual baseline completes every task on the calibration seed and evidence is deterministic', async () => {
  const eps = []
  for (const task of TASKS) {
    const ep = await run(task)
    assert.equal(ep.metrics.success, true, task)
    verifyEpisode(ep)
    eps.push(ep)
  }
  assert.deepEqual(await run('tracking'), eps[0])
  assert.equal(rank(eps, true)[0]!.summary.completed, 6)
  assert.deepEqual(verify(JSON.parse(JSON.stringify(collection(eps)))), collection(eps))
})
test('slower observation removes the advantage of reactive clicks under fixed actuation lag', async () => {
  const ep = await run('tracking', 'pixel')
  assert.ok(ep.metrics.attempts > 5)
  assert.equal(ep.metrics.success, false)
  assert.ok(ep.metrics.responseMs.length < ep.metrics.cueCount)
  assert.ok(ep.metrics.score < 50)
  verifyEpisode(ep)
})
test('an agent that ignores new instructions leaves two misses in the denominator', async () => {
  const ep = await run('redirect', 'anchor')
  const s = summarize([ep.metrics])
  assert.equal(s.interruptionCount, 2)
  assert.equal(s.interrupted, 0)
  assert.equal(s.interruptP50, null)
  assert.ok(s.stale > 0)
  assert.equal(s.usdPerSuccess, null)
})
test('deadlines apply to in-flight decisions and dropped actions cannot arrive late', async () => {
  const clock = virtualClock()
  const agent = simple(async (_f, signal) => {
    await clock.wait(12000, signal)
    return {
      actions: [{ type: 'click', x: 1, y: 2 }],
      usage: { inputTokens: 7, outputTokens: 2, usd: 0.000043 },
    }
  })
  const ep = await new Session({
    settings: settings('menu'),
    sensor,
    env: { ...DEFAULT_ENV, clock: 'wall' },
    agent,
    clock,
  }).run()
  assert.equal(ep.metrics.reason, 'time_limit')
  assert.equal(ep.events.length, 0)
  assert.equal(ep.metrics.cost.usd, 0.000043)
  verifyEpisode(ep)
})
test('a user override during a decision counts the stale action at delivery', async () => {
  const clock = virtualClock()
  const session = new Session({
    settings: settings('redirect'),
    env: { ...DEFAULT_ENV, clock: 'wall', callLimit: 1 },
    sensor,
    clock,
    agent: simple(async (f, signal) => {
      const b = readButtons(f, reader).find((b) => f.instruction.includes(b.label))!
      await clock.wait(25, signal)
      session.steer(b.label === 'Lunar' ? 'Delta' : 'Lunar')
      return { actions: [{ type: 'click', x: b.x, y: b.y }], usage: FREE }
    }),
  })
  const ep = await session.run()
  assert.equal(ep.metrics.reason, 'call_limit')
  assert.equal(ep.metrics.stale, 1)
  assert.equal(ep.events[0]?.at, 25)
  assert.equal(ep.events[1]?.at, 225)
  verifyEpisode(ep)
  assert.throws(() => rank([ep]), /exhibition/)
})
test('abort terminates a non-cooperative adapter; a second execution is rejected', async () => {
  const session = new Session({
    settings: settings('menu'),
    env: { ...DEFAULT_ENV, clock: 'wall' },
    sensor,
    agent: simple(() => new Promise(() => {})),
  })
  const pending = session.run()
  session.cancel()
  const ep = await pending
  assert.equal(ep.metrics.reason, 'cancelled')
  verifyEpisode(ep)
  await assert.rejects(session.run(), /already started/)
})
test('invalid actions and unreported cost cannot become successful free outcomes', async () => {
  const agent = simple(() => ({ actions: [{ type: 'click', x: -1, y: 520 }], usage: FREE }))
  const ep = await new Session({
    settings: settings('popup'),
    env: DEFAULT_ENV,
    sensor,
    agent,
  }).run()
  assert.equal(ep.metrics.reason, 'agent_error')
  assert.equal(ep.metrics.score, 0)
  assert.equal(ep.metrics.interruptionCount, 1)
  assert.equal(ep.metrics.cost.usd, null)
  verifyEpisode(ep)
})
test('a single decision can specify an ordered drag with waypoints followed by a wait', () => {
  const actions: Command[] = [
    {
      type: 'drag',
      path: [
        { x: 0, y: 0 },
        { x: 24, y: 73 },
        { x: 358, y: 220 },
      ],
      durationMs: 240,
    },
    { type: 'wait', ms: 110 },
  ]
  const { steps, duration } = expand(actions, 200)
  assert.equal(duration, 550)
  assert.equal(steps[0]?.input.type, 'down')
  assert.ok(steps.some((s) => s.offset === 320 && 'x' in s.input && s.input.x === 24))
  assert.deepEqual(steps.at(-1), { offset: 440, input: { type: 'up', x: 358, y: 220 } })
})
test('verification rejects invented outcomes, inputs, time, version or extra fields', async () => {
  const ep = await run()
  const alter = (fn: (data: typeof ep) => void) => {
    const data = structuredClone(ep)
    fn(data)
    assert.throws(() => verify(collection([data])))
  }
  alter((e) => {
    e.metrics.score = 100
  })
  alter((e) => {
    e.metrics.cost.usd = 1
  })
  alter((e) => {
    e.calls[0]!.returnedAt++
  })
  alter((e) => {
    e.calls[0]!.actions = [{ type: 'click', x: 5, y: 6 }]
  })
  alter((e) => {
    e.calls = []
  })
  alter((e) => {
    e.events.push(e.events.at(-1)!)
  })
  alter((e) => {
    e.events[0]!.at--
  })
  alter((e) => {
    e.events[0]!.input = { type: 'move', x: 999, y: -1 }
  })
  alter((e) => {
    Object.assign(e.agent, { secret: 'bad' })
  })
  alter((e) => {
    Object.assign(e, { protocol: 'old' })
  })
})
test('no hidden cases, duplicate cases, mixed clocks, or mixed paces in a comparison', async () => {
  const a = await run(),
    b = await run('menu', 'pixel')
  assert.equal(assertComparable([a, b]).byAgent.size, 2)
  assert.throws(() => rank([a, b], true), /every task/)
  assert.throws(() => rank([a, a]), /Duplicate/)
  assert.throws(() => rank([a, { ...b, settings: settings('menu', 41) }]), /same cases/)
  assert.throws(() => rank([a, { ...b, env: { ...b.env, clock: 'wall' } }]), /must match/)
  assert.throws(
    () => rank([a, { ...b, settings: { ...b.settings, pace: 'extended' } }]),
    /must match/,
  )
  const rows = rank([a, b, await run('menu', 'vector', 17), await run('menu', 'pixel', 17)])
  assert.deepEqual(paired(rows[0]!, rows[1]!), { difference: 0, ci95: [0, 0] })
})
test('unanswered and late cues are penalized; unknown costs propagate through summaries', () => {
  const t = new Trial(settings('redirect'))
  assert.throws(() => measure(t, []), /unfinished/)
  t.tick(t.limit)
  const m = measure(t, [], false)
  assert.equal(m.score, 0)
  assert.equal(m.cueCount, 3)
  assert.equal(m.interruptionCount, 2)
  const s = summarize([m, measure(t, [])])
  assert.equal(s.cost.usd, null)
  assert.equal(s.responseP50, null)
  assert.equal(s.accuracy, 0)
  assert.equal(s.completionP50, null)
  assert.equal(s.completion, 0)
  assert.equal(quantile([40, 10, 30, 20], 0.5), 25)
  assert.equal(quantile([], 0.95), null)
  assert.equal(bootstrap([100]), null)
  assert.deepEqual(bootstrap([10, 10]), [10, 10])
})
test('desktop clicks preserve wall time and have unknown API cost', () => {
  const t = new Trial(settings('menu'))
  for (const name of t.course.path)
    t.press(t.now + 400, { type: 'click', ...center(t.widgets().find((w) => w.label === name)!) })
  const ep = record(
    t,
    { name: 'Desktop', version: 'manual', kind: 'desktop' },
    { ...DEFAULT_ENV, surface: 'desktop', clock: 'wall', delayMs: 0 },
  )
  verifyEpisode(ep)
  assert.ok(ep.metrics.success)
  assert.equal(ep.metrics.cost.usd, null)
})

test('decision latency excludes terminal calls with no returned action', () => {
  const m = summarize(
    [],
    [
      { capturedAt: 0, returnedAt: 200, usage: FREE, actions: [{ type: 'click', x: 10, y: 10 }] },
      { capturedAt: 280, returnedAt: 380, usage: FREE, actions: [{ type: 'wait', ms: 40 }] },
      { capturedAt: 480, returnedAt: 500, usage: FREE, actions: [] },
    ],
  )
  assert.equal(m.decisionP50, 150)
  assert.equal(m.decisionP95, 195)
  assert.equal(m.returned, 2)
  assert.equal(m.callCount, 3)
})
