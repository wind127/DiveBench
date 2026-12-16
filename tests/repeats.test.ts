import test from 'node:test'
import assert from 'node:assert/strict'
import { repeatedMisses, decisions } from '../src/core/decisions'
import { Trial } from '../src/core/engine'
import { record, type Episode } from '../src/core/record'
import { type Call, type Task, DEFAULT_ENV, FREE } from '../src/core/spec'
import { initialTime, momentLink, publicReplay } from '../src/web/links'

function clicks(times: number[], task: Task = 'menu'): Episode {
  const trial = new Trial({ seed: 17, task, pace: 'standard' })
  const calls: Call[] = times.map((ms) => {
    const click = { type: 'click' as const, x: 2, y: 3 }
    trial.press(ms, click)
    return { actions: [click], capturedAt: ms - 80, returnedAt: ms, usage: FREE }
  })
  trial.tick(trial.limit)
  return record(
    trial,
    { name: 'Test Agent', version: '1.0', kind: 'chat' },
    { ...DEFAULT_ENV, delayMs: 0, clock: 'wall' },
    calls,
  )
}

test('summarize only full identical misses under one cue, skipping pure waits', () => {
  const ep = clicks([100, 200, 400, 500, 600, 700])
  ep.calls.splice(2, 0, {
    capturedAt: 210,
    returnedAt: 220,
    actions: [{ type: 'wait', ms: 80 }],
    usage: FREE,
  })
  const rows = decisions(ep)
  assert.equal(rows.length, 6)
  assert.deepEqual(repeatedMisses(rows), [{ start: 0, end: 5, length: 6, fromMs: 100, toMs: 700 }])
  const cut = (patch: Partial<(typeof rows)[number]>) =>
    rows.map((r, i) => (i === 3 ? { ...r, ...patch } : r))
  for (const patch of [{ hits: 1 }, { misses: 0 }, { changed: true }, { fullyDelivered: false }]) {
    assert.deepEqual(repeatedMisses(cut(patch)), [])
  }
  rows[2]!.call.actions = [{ type: 'click', x: 2, y: 4 }]
  assert.deepEqual(repeatedMisses(rows), [])
})

test('the identical input on a changed destination starts a new series', () => {
  const rows = decisions(clicks([2000, 2200, 2400, 3200, 3400, 3600, 3800, 4000], 'redirect'))
  assert.deepEqual(repeatedMisses(rows), [
    { start: 3, end: 7, length: 5, fromMs: 3200, toMs: 4000 },
  ])
})

test('timed links target one public run, remove unrelated parameters and exclude private data', () => {
  const ep = clicks([100, 200])
  const host = 'https://example.org/sub/'
  const link = publicReplay(ep, 'realtime', 400)
  assert.match(
    link,
    /^#\/replays\/realtime\/menu-17-standard-canvas-node-wall-0-80-1024-0\?agent=Test\+Agent&task=menu&at=400$/,
  )
  assert.equal(
    momentLink(host + '?outside=1' + link + '&debug=2', 644),
    host + publicReplay(ep, 'realtime', 644),
  )
  assert.equal(initialTime(new URLSearchParams('at=482')), 482)
  for (const bad of ['NaN', '-90', '2.3', '123123123123'])
    assert.equal(initialTime(new URLSearchParams({ at: bad })), 0)
  for (const source of ['import', 'local', 'none'])
    assert.equal(momentLink(host + '#/replays/' + source + '/123', 500), null)
})
