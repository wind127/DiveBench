/** Pair two screenshot controllers through a real browser, outside the instrumented board. */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { deepStrictEqual, ok } from 'node:assert/strict'
import { collection, type Episode, parseEvidence, rank, paired } from '../src/core/record'
import { DEFAULT_ENV, TASKS } from '../src/core/spec'
import { testSeeds } from '../node/suites'
import { DESKTOP_SEEDS, desktopCases, desktopStudy } from '../src/core/desktop'
import { VERSION } from '../src/core/spec'

const { values } = parseArgs({
  options: { out: { type: 'string' }, check: { type: 'boolean' }, index: { type: 'boolean' } },
})
const seeds = Array.from(
  { length: 6 },
  (_, i) =>
    createHash('sha256')
      .update('DiveBench-v1-desktop-' + i)
      .digest()
      .readUInt32BE(0) % 10000,
)
deepStrictEqual(seeds, DESKTOP_SEEDS)
const release = values.check || values.index
if (release && values.out) throw new Error('Release checks and indexing use the published holdout')
ok(seeds.every((s) => !testSeeds(20).includes(s)) && new Set(seeds).size === 6)
const expected = seeds.flatMap((seed, i) =>
  (i % 2 === 0 ? ['pixel', 'vector'] : ['vector', 'pixel']).map((pilot) => ({ seed, pilot })),
)
const folder = values.out ?? join('runs', 'desktop-' + Date.now())
const file = release ? 'experiments/desktop/holdout.json' : join(folder, 'holdout.json')
const read = (path: string) => parseEvidence(readFileSync(path, 'utf8')).episodes
if (!release) {
  if (existsSync(folder)) throw new Error('Choose a fresh output folder')
  mkdirSync(folder, { recursive: true })
  const episodes: Episode[] = []
  for (const { seed, pilot } of expected) {
    const path = join(folder, pilot + '-' + seed + '.json')
    const run = spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        'examples/desktop.ts',
        '--pilot',
        pilot,
        '--seed',
        String(seed),
        '--out',
        path,
      ],
      { stdio: 'inherit', windowsHide: true },
    )
    if (run.error || run.status !== 0)
      throw run.error ?? new Error('The browser did not finish seed ' + seed + ' for ' + pilot)
    episodes.push(...read(path))
  }
  writeFileSync(file, JSON.stringify(collection(episodes)) + '\n', { flag: 'wx' })
}
const episodes = read(file)
deepStrictEqual(
  episodes.map((e) => ({
    name: e.agent.name,
    kind: e.agent.kind,
    settings: e.settings,
    env: e.env,
  })),
  expected.flatMap(({ seed, pilot }) =>
    TASKS.map((task) => ({
      name: pilot === 'pixel' ? 'Playwright Pixel' : 'Playwright Vector',
      kind: 'desktop',
      settings: { task, seed, pace: 'standard' },
      env: { ...DEFAULT_ENV, clock: 'wall', delayMs: 0, surface: 'desktop' },
    })),
  ),
)
const { summary } = desktopStudy(episodes)
const manifest = {
  protocol: VERSION,
  sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
  ...summary,
}
const index = release ? 'experiments/desktop/index.json' : join(folder, 'index.json')
if (values.check) deepStrictEqual(JSON.parse(readFileSync(index, 'utf8')), manifest)
else writeFileSync(index, JSON.stringify(manifest, null, 2) + '\n', { flag: release ? 'w' : 'wx' })
if (release) {
  const source = 'experiments/desktop/session.json'
  const report = 'experiments/desktop/session-summary.json'
  const runs = read(source)
  deepStrictEqual(
    runs.map((e) => e.settings),
    desktopCases(0, 'standard', true),
  )
  for (const ep of runs) {
    deepStrictEqual(ep.agent, {
      kind: 'desktop',
      version: 'self-reported',
      name: 'Playwright Vector single session',
    })
    deepStrictEqual(ep.env, episodes[0]!.env)
  }
  const { summary, agent } = rank(runs, true)[0]!
  const result = {
    protocol: VERSION,
    sha256: createHash('sha256').update(readFileSync(source)).digest('hex'),
    agent,
    summary,
  }
  if (values.check) deepStrictEqual(JSON.parse(readFileSync(report, 'utf8')), result)
  else writeFileSync(report, JSON.stringify(result, null, 2) + '\n')
  console.log('Verified ' + runs.length + ' additional single-session desktop episodes')
}
const ranking = rank(episodes, true)
console.table(
  ranking.map(({ agent, summary: m, tasks }) => ({
    agent: agent.name,
    score: m.score,
    completed: m.completed + '/' + m.count,
    tracking: tasks[0]!.correct + '/' + 5 * seeds.length,
    attempts: tasks[0]!.attempts,
    accuracy: m.accuracy,
    interruptMs: m.interruptP50,
  })),
)
console.log('Leader minus other', paired(ranking[0]!, ranking[1]!))
console.log('Verified ' + episodes.length + ' desktop episodes in ' + file)
