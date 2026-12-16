import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertComparable, identical, parseEvidence, rank } from '../src/core/record'
import { VERSION } from '../src/core/spec'
import type { Board, Track } from '../src/web/data'
import { checkSuite } from './suites'

const folder = join('public', 'data')
const file = join(folder, 'board.json')
const source = JSON.parse(readFileSync(join(folder, 'tracks.json'), 'utf8')) as {
  id: string
  file: string
  collected: string
}[]
const tracks: Track[] = source.map((item) => {
  if (!/^[a-z0-9-]+$/.test(item.id) || !/^[-a-z0-9]+\.json$/.test(item.file))
    throw new Error('Invalid track name')
  const bytes = readFileSync(join(folder, item.file))
  const hash = createHash('sha256').update(bytes).digest('hex')
  const { episodes, suite } = parseEvidence(bytes.toString('utf8'))
  if (item.id !== suite) throw new Error('Mismatched suite label in ' + item.file)
  checkSuite(item.id, episodes)
  const { seeds } = assertComparable(episodes, true)
  const rows = rank(episodes, true)
  const first = episodes[0]!
  console.log(
    item.id,
    episodes.length,
    'episodes',
    rows.map((r) => [r.agent.name, r.summary.score]),
  )
  return {
    ...item,
    sha256: hash,
    count: episodes.length,
    seeds,
    rows,
    pace: first.settings.pace,
    env: first.env,
  }
})
if (!tracks.length || new Set(tracks.map((t) => t.id)).size !== tracks.length)
  throw new Error('Missing or duplicate track')
const board: Board = { protocol: VERSION, tracks }
if (process.argv.includes('--check')) {
  if (!existsSync(file) || !identical(JSON.parse(readFileSync(file, 'utf8')), board))
    throw new Error('Board is stale. Recompute with npm run board.')
  console.log('Published results reproduce from traces.')
} else writeFileSync(file, JSON.stringify(board, null, 2) + '\n')
