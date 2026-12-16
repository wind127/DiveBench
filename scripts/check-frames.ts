/** Compare every recorded PNG with its pre-decision state on the original host. */
import { strict as assert } from 'node:assert'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { nodeSurface } from '../node/surface'
import { makeSensor } from '../src/render/sensor'
import { parseEvidence } from '../src/core/record'
import { restore } from '../src/core/engine'
import { expand } from '../src/core/commands'

const { positionals } = parseArgs({ allowPositionals: true })
if (positionals.length !== 1) throw new Error('Provide one directory from npm run pilot')
const directory = positionals[0]!
const files = readdirSync(directory)
  .filter((f) => f.endsWith('.png'))
  .sort()
const data = parseEvidence(readFileSync(join(directory, 'evidence.json'), 'utf8'))
let next = 0
for (const ep of data.episodes) {
  assert.equal(ep.agent.kind, 'http')
  assert.equal(ep.agent.version, 'terminal-1')
  assert.equal(ep.env.surface, 'canvas-node')
  assert.ok(!ep.events.some((e) => e.input.type === 'steer'), 'Unexpected operator edit')
  const render = makeSensor(nodeSurface)
  let delivered = 0
  for (const call of ep.calls) {
    // Inputs of the current call may have the same timestamp as the capture.
    const state = restore(ep.settings, ep.events.slice(0, delivered), call.capturedAt)
    const frame = render(state)
    const expected = Buffer.from(frame.png().split(',')[1]!, 'base64')
    const name = String(next + 1).padStart(3, '0') + '.png'
    assert.equal(files[next], name, 'Expected file ' + name)
    assert.ok(
      expected.equals(readFileSync(join(directory, name))),
      'Frame differs from the rendered observation in ' + name,
    )
    delivered += expand(call.actions, ep.env.delayMs).steps.length
    const metadata = join(directory, name.replace(/\.png$/, '.json'))
    // Early samples recorded PNGs only.
    if (existsSync(metadata)) {
      const { id, png, width, height, elapsedMs, instruction } = JSON.parse(
        readFileSync(metadata, 'utf8'),
      )
      assert.equal(id, next + 1)
      assert.equal(png.split('/').at(-1), name)
      assert.deepEqual(
        [width, height, elapsedMs, instruction],
        [frame.width, frame.height, frame.elapsedMs, frame.instruction],
      )
    }
    next++
  }
  console.log(ep.settings.task, ep.calls.length, 'frames checked')
}
assert.equal(next, files.length, 'Unexpected additional images')
console.log(next, 'PNGs matched the reconstructed observations byte for byte.')
