import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { parseEvidence } from '../src/core/record'
import { csvCell, csvReport } from '../src/core/csv'

test('the report distinguishes absent fees, zero fees and textual versions', () => {
  assert.equal(csvCell(null), '')
  assert.equal(csvCell(0), '0')
  assert.equal(csvCell('-2026'), "'-2026")
  assert.equal(csvCell('+preview'), "'+preview")
  assert.equal(csvCell(-3), '-3')
  assert.equal(csvCell('A "quote", B'), '"A ""quote"", B"')
  assert.throws(() => csvReport([]))
})

test('machine-readable reports preserve timing conditions and independent interrupt measures', () => {
  const { episodes, suite } = parseEvidence(readFileSync('public/data/stream.json', 'utf8'))
  const table = csvReport(episodes, suite)
    .split('\n')
    .map((line) => line.split(','))
  const header = table.shift()!
  assert.equal(new Set(header).size, header.length)
  assert.equal(episodes.length, table.length)
  for (const [index, row] of table.entries()) {
    const ep = episodes[index]!
    assert.equal(row.length, header.length)
    const field = (key: string) => row[header.indexOf(key)]
    assert.equal(field('suite'), 'stream')
    assert.equal(field('surface'), ep.env.surface)
    assert.equal(field('progress'), String(ep.metrics.progress))
    assert.equal(field('usd'), '0')
    assert.equal(Number(field('calls')), ep.calls.length)
    assert.equal(
      Number(field('linked_interruptions')) + Number(field('prior_frame_interruptions')),
      ep.metrics.interruptMs.length,
    )
  }
})
