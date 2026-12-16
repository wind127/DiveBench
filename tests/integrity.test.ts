import test from 'node:test'
import assert from 'node:assert/strict'
import { type Agent, EndSession } from '../src/agents/protocol'
import { collection, record, verify, verifyEpisode } from '../src/core/record'
import { Session, virtualClock } from '../src/core/runner'
import { Trial } from '../src/core/engine'
import { DEFAULT_ENV, FREE } from '../src/core/spec'
import { makeSensor } from '../src/render/sensor'
import { nodeSurface } from '../node/surface'

const settings = { task: 'menu', pace: 'standard', seed: 17 } as const
const sensor = makeSensor(nodeSurface)
const info = { name: 'Terminator', version: '1', kind: 'vision' } as const
function run(decide: Agent['decide'], limit = 1) {
  return new Session({
    settings,
    sensor,
    agent: { info, decide },
    env: { ...DEFAULT_ENV, callLimit: limit },
  }).run()
}

test('adapter termination must have a matching terminal decision and timestamp', async () => {
  const clock = virtualClock()
  const ep = await new Session({
    settings,
    sensor,
    clock,
    env: { ...DEFAULT_ENV, clock: 'wall' },
    agent: {
      info,
      decide: async (_frame, signal) => {
        await clock.wait(125, signal)
        throw new EndSession('finished', FREE)
      },
    },
  }).run()
  verifyEpisode(ep)
  assert.equal(ep.metrics.reason, 'agent_stopped')
  assert.throws(() => verify(collection([{ ...ep, calls: [] }])), /final empty decision/)
  const tampered = structuredClone(ep)
  tampered.calls[0]!.returnedAt--
  assert.throws(() => verifyEpisode(tampered), /terminate/)
  const failed = await run(() => {
    throw new Error('unavailable')
  })
  verifyEpisode(failed)
  assert.throws(() => verifyEpisode({ ...failed, calls: [] }), /final empty decision/)
})

test('a call limit cannot discard a wait or an undelivered input', async () => {
  const ep = await run(() => ({ actions: [{ type: 'wait', ms: 300 }] }))
  verifyEpisode(ep)
  assert.equal(ep.metrics.reason, 'call_limit')
  const extra = structuredClone(ep)
  extra.calls[0]!.actions = [{ type: 'wait', ms: 500 }]
  assert.throws(() => verifyEpisode(extra), /last plan/)
  const lost = structuredClone(ep)
  lost.calls[0]!.actions = [{ type: 'click', x: 0, y: 0 }]
  assert.throws(() => verifyEpisode(lost), /Missing delivered action/)
})

test('virtual time cannot silently skip a decision before a deadline', async () => {
  const ep = await run(() => ({ actions: [{ type: 'wait', ms: 3000 }] }), 4)
  verifyEpisode(ep)
  assert.equal(ep.metrics.reason, 'time_limit')
  assert.equal(ep.calls.length, 3)
  assert.throws(
    () => verifyEpisode({ ...ep, calls: ep.calls.slice(0, -1) }),
    /Missing virtual decision/,
  )
})

test('a desktop session has no adapter or injected delivery delay', () => {
  const t = new Trial(settings)
  t.press(15, { type: 'stop', reason: 'call_limit' })
  const invalid = record(
    t,
    { ...info, kind: 'desktop' },
    { ...DEFAULT_ENV, clock: 'wall', surface: 'desktop', delayMs: 0 },
  )
  assert.throws(() => verifyEpisode(invalid), /desktop session/)
  const timed = new Trial(settings)
  timed.tick(timed.limit)
  const delayed = record(
    timed,
    { ...info, kind: 'human' },
    { ...DEFAULT_ENV, clock: 'wall', surface: 'desktop' },
  )
  assert.throws(() => verifyEpisode(delayed), /desktop session/)
})
