import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEvidence } from '../src/core/record'

const run = (...args: string[]) =>
  spawnSync(process.execPath, ['divebench.mjs', ...args], { encoding: 'utf8', timeout: 60000 })
const ok = (...args: string[]) => {
  const result = run(...args)
  assert.equal(result.status, 0, result.stderr || String(result.error))
  return result.stdout
}
const failure = (expected: RegExp, ...args: string[]) => {
  const result = run(...args)
  assert.equal(result.status, 1)
  assert.match(result.stderr, expected)
}
const fresh = () => {
  mkdirSync('runs', { recursive: true })
  const base = mkdtempSync(join('runs', 'test-'))
  return (name: string) => join(base, name + '.json')
}
const read = (name: string) => readFileSync(name, 'utf8')
test('the CLI rejects incompatible suite decoders before a network call or checkpoint', () => {
  const path = fresh()
  failure(
    /decoder differs/,
    'run',
    '--config',
    'examples/owl.json',
    '--agents',
    'owl',
    '--suite',
    'realtime',
    '--out',
    path('owl'),
  )
  failure(
    /decoder differs/,
    'run',
    '--config',
    'examples/qwen-schema.json',
    '--agents',
    'qwen',
    '--suite',
    'json',
    '--out',
    path('qwen'),
  )
  failure(
    /expects stream/,
    'run',
    '--suite',
    'stream',
    '--agents',
    'vector',
    '--out',
    path('fake-stream'),
  )
})

test('the CLI resumes at a complete case boundary with the same evidence and no overwrite', () => {
  const path = fresh()
  const base = path('complete'),
    resume = path('resume')
  const plan = [
    'run',
    '--tasks',
    'menu',
    '--seeds',
    '2,4',
    '--agents',
    'pixel,vector',
    '--seed-break',
    '1',
    '--out',
  ]
  ok(...plan, base)
  const lines = read(base + '.ndjson')
    .trim()
    .split(/\r?\n/)
  assert.equal(lines.length, 5)
  writeFileSync(resume + '.ndjson', lines.slice(0, 3).join('\n'))
  failure(
    /settings do not match/,
    'run',
    '--tasks',
    'menu',
    '--seeds',
    '2,4',
    '--agents',
    'pixel,vector',
    '--out',
    resume,
    '--resume',
  )
  ok(...plan, resume, '--resume')
  assert.equal(read(base), read(resume))
  assert.equal(read(base + '.ndjson'), read(resume + '.ndjson'))
  const original = read(base)
  failure(/File exists/, ...plan, base)
  assert.equal(read(base), original)
  const wrong = path('wrong')
  writeFileSync(wrong + '.ndjson', [lines[0], lines[2]].join('\n') + '\n')
  failure(/plan mismatch/, ...plan, wrong, '--resume')
})
test('CLI merge validates paired grids and report exports both CSV and JSON', () => {
  const path = fresh()
  const [a, b, c] = [path('one'), path('two'), path('merged')]
  for (const [agent, out] of [
    ['vector', a],
    ['anchor', b],
  ] as const)
    ok('run', '--tasks', 'menu', '--agents', agent, '--out', out)
  ok('merge', a, b, '--out', c)
  assert.equal(parseEvidence(read(c)).episodes.length, 2)
  assert.equal(JSON.parse(ok('report', c, '--json')).leaderDifferences.length, 1)
  const lines = ok('report', c, '--csv').trim().split(/\r?\n/)
  assert.equal(lines.length, 3)
  assert.match(lines[0]!, /responded,cues,interruptions_answered/)
  assert.match(ok('report', c), /Vector/)
  failure(/either --csv or --json/, 'report', c, '--csv', '--json')
  failure(/every task/, 'report', c, '--csv', '--full')
  failure(/Duplicate/, 'report', a, a, '--csv')
  failure(/every task/, 'verify', c, '--full')
  failure(/Duplicate/, 'merge', a, a, '--out', path('duplicate'))
})
