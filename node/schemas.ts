import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { COLLECTION } from '../src/core/record'
import { DECISION, STREAM_REPLY } from '../src/core/spec'
import { HTTP_FRAME, STREAM_FRAME } from './frame'

const schemas = {
  observation: HTTP_FRAME,
  decision: DECISION,
  evidence: COLLECTION,
  'stream-observation': STREAM_FRAME,
  'stream-decision': STREAM_REPLY,
}
const check = process.argv.includes('--check')
if (!check) mkdirSync('schemas', { recursive: true })
for (const [name, schema] of Object.entries(schemas)) {
  const path = 'schemas/' + name + '.schema.json'
  const data = {
    $id: 'https://raw.githubusercontent.com/wind127/DiveBench/main/' + path,
    title: 'DiveBench v1 ' + name,
    ...z.toJSONSchema(schema, { target: 'draft-2020-12', reused: 'ref' }),
  }
  const raw = JSON.stringify(data, null, 2) + '\n'
  if (check) {
    if (readFileSync(path, 'utf8').replaceAll('\r\n', '\n') !== raw)
      throw new Error('Refresh ' + path + ' with npm run schemas')
  } else writeFileSync(path, raw)
}
console.log(check ? 'Wire schemas match the implementation.' : 'Wrote schemas to schemas/.')
