import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Trial } from '../src/core/engine'
import { targetAt } from '../src/core/course'
import { DEFAULT_ENV, VERSION } from '../src/core/spec'
import { record, parseEvidence } from '../src/core/record'
import { desktopCases, desktopStudy, firstLandings } from '../src/core/desktop'

test('the first tracking attempt uses release geometry and survives retries and skipped waves', () => {
  const trial = new Trial({ seed: 123, task: 'tracking', pace: 'standard' })
  const at = (ms: number, delta: number) => {
    const p = targetAt(trial.course, trial.settings, ms)
    return { x: p.x + delta, y: p.y }
  }
  // Same point on down and up. By release the target is just out of reach.
  trial.press(10, { type: 'down', ...at(100, 37) })
  trial.press(100, { type: 'up', ...at(100, 37) })
  trial.press(250, { type: 'click', ...at(250, 0) })
  trial.press(4400, { type: 'click', ...at(4400, 32) })
  trial.tick(trial.limit)
  const ep = record(
    trial,
    { name: 'Test', kind: 'desktop', version: 'self-reported' },
    { ...DEFAULT_ENV, clock: 'wall', surface: 'desktop', delayMs: 0 },
  )
  const events = firstLandings(ep)
  assert.equal(trial.correct, 2)
  assert.deepEqual(events, [
    { at: 100, dx: 37, dy: 0, radius: 36, distance: 37, hit: false },
    null,
    { at: 4400, dx: 32, dy: 0, radius: 32, distance: 32, hit: true },
    null,
    null,
  ])
})

test('fixed desktop plan uses the full study grid regardless of prior single-seed settings', () => {
  const cases = desktopCases(42, 'extended', true)
  assert.equal(cases.length, 36)
  const { episodes } = parseEvidence(readFileSync('experiments/desktop/holdout.json', 'utf8'))
  const pixel = episodes.filter((e) => e.agent.name === 'Playwright Pixel')
  assert.deepEqual(
    cases,
    pixel.map((ep) => ep.settings),
  )
  const single = desktopCases(42, 'extended', false)
  assert.equal(single.length, 6)
  assert(single.every((s) => s.seed === 42 && s.pace === 'extended'))
})

test('desktop evidence is digest-bound, complete, unranked and in the planned order', () => {
  const bytes = readFileSync('experiments/desktop/holdout.json')
  const manifest = JSON.parse(readFileSync('experiments/desktop/index.json', 'utf8'))
  const { episodes, suite } = parseEvidence(bytes.toString('utf8'))
  assert.equal(suite, undefined)
  const { summary } = desktopStudy(episodes)
  assert.deepEqual(manifest, {
    protocol: VERSION,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    ...summary,
  })
  assert.throws(() => desktopStudy(episodes.slice(1)), /metadata/)
  assert.throws(() => desktopStudy(episodes.toReversed()), /order/)
  assert.throws(() => firstLandings(episodes[1]!), /tracking/)
})
