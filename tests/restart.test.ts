import assert from 'node:assert/strict'
import test from 'node:test'
import type { Agent, Observation } from '../src/agents/protocol'
import { watchInstruction, type Mode } from '../src/agents/restart'
import { center, Trial } from '../src/core/engine'
import { interruptEnv, revisedTeam } from '../src/core/interrupt'
import { MODELS } from '../src/core/menuStudy'
import { collection, rank, record, verify } from '../src/core/record'
import { reduceRestart, restartCase } from '../src/core/restart'
import { type Call, type Decision, FREE, STREAM_DECISION } from '../src/core/spec'

function mock() {
  const requests: {
    resolve: (d: Decision) => void
    reject: (e: unknown) => void
    signal: AbortSignal
  }[] = []
  const agent: Agent = {
    info: { name: 'Example', kind: 'chat', version: '1' },
    unmetered: true,
    decide: (_, signal) =>
      new Promise<Decision>((resolve, reject) => requests.push({ signal, resolve, reject })),
  }
  return { agent, requests }
}
const view = (elapsedMs: number, instruction: string): Observation => ({
  width: 960,
  height: 540,
  elapsedMs,
  instruction,
  png: () => assert.fail('Unexpected encoding'),
  pixels: () => assert.fail('Unexpected pixel read'),
})
const decision: Decision = { actions: [{ type: 'click', x: 450, y: 234 }], usage: FREE }

test('restart cancels only on a visible change and ignores an uncooperative late reply', async () => {
  const { agent, requests } = mock()
  const a = watchInstruction(agent, 'restart')
  const parent = new AbortController()
  const first = a.decide(view(0, 'first'), parent.signal)
  assert.equal(a.stream?.writable(), true)
  a.stream!.send(view(80, 'first'))
  assert.equal(requests[0]!.signal.aborted, false)
  a.stream!.send(view(160, 'changed'))
  assert.equal(requests[0]!.signal.aborted, true)
  assert.deepEqual(await first, { frameMs: 160, actions: [{ type: 'wait', ms: 1 }], usage: FREE })
  assert.equal(a.stream?.writable(), false)
  const second = a.decide(view(240, 'changed'), parent.signal)
  requests[0]!.resolve(decision)
  await Promise.resolve()
  assert.equal(a.stream?.writable(), true)
  requests[1]!.resolve(decision)
  assert.deepEqual(STREAM_DECISION.parse(await second), { frameMs: 240, ...decision })
  assert.equal(parent.signal.aborted, false)
  a.stream!.close()
})
test('finish uses the first frame and a pending request is cancelled on close', async () => {
  const { agent, requests } = mock()
  assert.throws(() => watchInstruction({ ...agent, unmetered: false }, 'finish'), /unmetered/)
  const a = watchInstruction(agent, 'finish')
  const signal = new AbortController().signal
  const first = a.decide(view(100, 'A'), signal)
  a.stream!.send(view(200, 'B'))
  assert.equal(requests[0]!.signal.aborted, false)
  requests[0]!.resolve(decision)
  assert.deepEqual(await first, { frameMs: 100, ...decision })
  const late = a.decide(view(300, 'B'), signal)
  a.stream!.close()
  assert.equal(requests[1]!.signal.aborted, true)
  await assert.rejects(Promise.resolve(late), /closed/)
  requests[1]!.reject(new Error('Unused reply'))
})
test('model errors and external cancellation propagate without fabricating a wait', async () => {
  const { agent, requests } = mock()
  const parent = new AbortController()
  const a = watchInstruction(agent, 'restart')
  const res = a.decide(view(0, 'A'), parent.signal)
  parent.abort()
  assert.equal(requests[0]!.signal.aborted, true)
  requests[0]!.reject(new Error('cancelled'))
  await assert.rejects(Promise.resolve(res), /cancelled/)
  assert.equal(a.stream!.writable(), false)
})

const model = MODELS[0]
function makeCase(seed: number, mode: Mode, missing = false) {
  const t = new Trial({ task: 'redirect', seed, pace: 'standard' })
  const initial = t.route
  t.press(401, { type: 'steer', team: revisedTeam(initial, seed) })
  const calls: Call[] = []
  const click = (at: number, frames: number[], team: string) => {
    const cmd = { type: 'click' as const, ...center(t.widgets().find((w) => w.label === team)!) }
    calls.push({ frames, capturedAt: frames[0]!, returnedAt: at, actions: [cmd], usage: FREE })
    t.press(at, cmd)
  }
  if (mode === 'restart') {
    calls.push({
      capturedAt: 450,
      returnedAt: 451,
      frames: [0, 150, 300, 450],
      actions: [{ type: 'wait', ms: 1 }],
      usage: FREE,
    })
  } else click(940, [0, 300, 620, 900], initial)
  if (!missing) click(1600, [1100, 1300, 1500], t.route)
  t.tick(t.limit)
  const agent = {
    name: model.name + ' ' + mode,
    kind: 'stream' as const,
    version: 'Q4_K_M-Q8_0-schema1',
  }
  return verify(collection([record(t, agent, interruptEnv, calls)])).episodes[0]!
}
test('first-click success counts missing responses and preserves paired order', () => {
  const eps = [
    makeCase(10, 'finish'),
    makeCase(10, 'restart'),
    makeCase(11, 'restart', true),
    makeCase(11, 'finish'),
  ]
  const summary = reduceRestart(eps, model, [10, 11])
  assert.equal(summary.difference, 0.5)
  assert.deepEqual(
    summary.policies.map((r) => [
      r.current,
      r.previous,
      r.answered,
      r.missing,
      r.restarts,
      r.responseP50,
    ]),
    [
      [0, 2, 2, 0, 0, 1199],
      [1, 0, 1, 1, 2, 1199],
    ],
  )
  assert.throws(() => rank(eps), /exhibition/)
  assert.throws(() => reduceRestart([...eps].reverse(), model, [10, 11]), /paired/)
  assert.throws(() => restartCase(eps[1]!, 'finish'), /marker/)
  const changed = structuredClone(eps[1]!)
  changed.calls[0]!.actions = [{ type: 'wait', ms: 99 }]
  assert.throws(() => restartCase(changed, 'restart'), /marker/)
})
