import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { join, dirname } from 'node:path'
import { Trial, center } from '../src/core/engine'
import { parseEvidence } from '../src/core/record'
import { makeSensor } from '../src/render/sensor'
import { nodeSurface } from '../node/surface'

for (const compact of [false, true])
  test(
    'terminal pilot verifies its frames and ignores stale decisions in ' +
      (compact ? 'compact' : 'full') +
      ' mode',
    { timeout: 65000 },
    async () => {
      const child = spawn(
        process.execPath,
        [
          '--import',
          'tsx',
          'examples/terminal.ts',
          '--name',
          'Pilot test',
          '--seed',
          '546',
          '--task',
          'menu',
          ...(compact ? ['--compact'] : []),
        ],
        { windowsHide: true },
      )
      const done = once(child, 'close')
      let diagnostic = ''
      child.stderr.on('data', (data) => {
        diagnostic += data
      })
      const lines = createInterface({ input: child.stdout })
      const t = new Trial({ task: 'menu', seed: 546, pace: 'extended' })
      const render = makeSensor(nodeSurface)
      let index = 0,
        dir = ''
      try {
        for await (const line of lines) {
          if (!line.startsWith('FRAME ')) continue
          const data = JSON.parse(line.slice(6))
          const message = JSON.parse(readFileSync(data.png.replace(/\.png$/, '.json'), 'utf8'))
          if (compact) assert.ok(line.length < 80, 'Avoid pseudo-terminal wrapping')
          assert.deepEqual(data, compact ? { id: message.id, png: message.png } : message)
          assert.deepEqual(Object.keys(message).sort(), [
            'elapsedMs',
            'height',
            'id',
            'instruction',
            'png',
            'width',
          ])
          assert.equal(message.instruction, t.instruction)
          assert.equal(message.id, index + 1)
          const png = readFileSync(message.png)
          dir = dirname(message.png)
          const expected = Buffer.from(render(t).png().split(',')[1]!, 'base64')
          assert.ok(png.equals(expected), 'The PNG must be the correct observation for this turn')
          const p = center(t.widgets().find((w) => w.label === t.course.path[index])!)
          const action = { type: 'click' as const, ...p }
          if (index === 0) child.stdin.write('broken input\n')
          else
            child.stdin.write(
              JSON.stringify({ id: index, actions: [{ type: 'click', x: 2, y: 3 }] }) + '\n',
            )
          child.stdin.write(JSON.stringify({ id: message.id, actions: [action] }) + '\n')
          t.press(200 * ++index, action)
        }
        const [code] = await done
        assert.equal(code, 0, diagnostic)
        assert.equal(index, 3)
        assert.match(diagnostic, /Invalid decision/)
        assert.match(diagnostic, /Expired or unknown/)
        const ep = parseEvidence(readFileSync(join(dir, 'evidence.json'), 'utf8')).episodes[0]!
        assert.equal(ep.metrics.success, true)
        assert.equal(ep.metrics.attempts, 3)
        assert.equal(ep.metrics.cost.usd, null)
        assert.equal(ep.agent.name, 'Pilot test')
        assert.equal(ep.env.clock, 'wall')
        const check = spawnSync(
          process.execPath,
          ['--import', 'tsx', 'scripts/check-frames.ts', dir],
          { windowsHide: true, encoding: 'utf8', timeout: 20000 },
        )
        if (check.error) throw check.error
        assert.equal(check.status, 0, check.stderr)
        assert.match(check.stdout, /3 PNGs matched/)
      } finally {
        lines.close()
        child.stdin.end()
        if (child.exitCode === null) child.kill()
      }
    },
  )
