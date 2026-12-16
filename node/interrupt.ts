import { fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { serveExample } from '../examples/stream'
import {
  type InterruptStudy,
  OFFSETS,
  READERS,
  interruptEnv,
  reduceInterrupt,
} from '../src/core/interrupt'
import { collection, type Episode, identical, parseEvidence } from '../src/core/record'
import { Session } from '../src/core/runner'
import { VERSION } from '../src/core/spec'
import { makeSensor } from '../src/render/sensor'
import { createGateway } from './adapters'
import { readGateways } from './config'
import { intervene } from './intervene'
import { nodeSurface } from './surface'
import { testSeeds } from './suites'

const { values } = parseArgs({
  options: {
    check: { type: 'boolean' },
    index: { type: 'boolean' },
    smoke: { type: 'boolean' },
    out: { type: 'string' },
    host: { type: 'boolean' },
  },
})
const published = join('public', 'data', 'interrupt')
const folder = values.out ?? (values.check ? published : join('runs', 'interrupt-' + Date.now()))
const seeds = testSeeds(6)

async function serve() {
  if (!process.send) throw new Error('Start the parent experiment to use this option')
  const ws = serveExample(0)
  process.once('disconnect', () => {
    for (const client of ws.clients) client.terminate()
    ws.close()
  })
  await once(ws, 'listening')
  const address = ws.address()
  if (!address || typeof address === 'string') throw new Error('Could not obtain a loopback port')
  process.send(address.port)
}

async function collect(port: number) {
  const sensor = makeSensor(nodeSurface)
  const config = readGateways('examples/stream.json')
  const readers = ['first', 'latest'].map((key, i) => {
    const cfg = config.get(key)!
    if (cfg.info.kind !== 'stream' || cfg.info.name !== READERS[i] || cfg.token)
      throw new Error('Expected uncredentialed example controllers')
    return { ...cfg, endpoint: 'ws://127.0.0.1:' + port + '/' + key }
  })
  const groups = new Map(OFFSETS.map((ms) => [ms, [] as Episode[]]))
  let number = 0
  for (const [block, seed] of seeds.entries()) {
    for (let step = 0; step < OFFSETS.length; step++) {
      const offset = OFFSETS[(block + step) % OFFSETS.length]!
      // Alternate the leading controller between adjacent seeds for every intervention time.
      const order = block % 2 ? [...readers].reverse() : readers
      for (const cfg of order) {
        const session = new Session({
          settings: { task: 'redirect', seed, pace: 'standard' },
          env: interruptEnv,
          agent: createGateway(cfg),
          sensor,
        })
        const [, ep] = await Promise.all([intervene(session, offset), session.run()])
        groups.get(offset)!.push(ep)
        const change = ep.events.find((e) => e.input.type === 'steer')
        console.log(
          ++number,
          seed,
          offset,
          cfg.info.name,
          change?.at,
          ep.metrics.reason,
          ep.metrics.stale,
        )
      }
    }
  }
  for (const [offset, episodes] of groups) {
    writeFileSync(join(folder, offset + '.json'), JSON.stringify(collection(episodes)) + '\n', {
      flag: 'wx',
    })
  }
}

async function run() {
  if (!values.check && !values.index) {
    if (!values.smoke) {
      if (existsSync(folder)) throw new Error('Choose a fresh output folder')
      mkdirSync(folder, { recursive: true })
    }
    const child = fork(new URL(import.meta.url), ['--host'], { execArgv: ['--import', 'tsx'] })
    const exit = once(child, 'exit')
    try {
      const [port] = await Promise.race([
        once(child, 'message', { signal: AbortSignal.timeout(30000) }),
        exit.then(() => {
          throw new Error('Frame server exited')
        }),
      ])
      if (!Number.isInteger(port) || port < 1 || port > 65535)
        throw new Error('Frame server did not start')
      if (values.smoke) {
        const response = await fetch('http://127.0.0.1:' + port + '/', {
          signal: AbortSignal.timeout(3000),
        })
        if (response.status !== 426) throw new Error('Unexpected frame server response')
        await response.body?.cancel()
        console.log('Example frame server is ready')
      } else await collect(port)
    } finally {
      if (child.connected) child.disconnect()
      if (child.exitCode === null && child.signalCode === null) {
        const timer = setTimeout(() => child.kill(), 3000)
        try {
          await exit
        } finally {
          clearTimeout(timer)
        }
      }
    }
  }
  if (values.smoke) {
    console.log('Frame server stopped')
    return
  }
  const study: InterruptStudy = { protocol: VERSION, seeds, points: [] }
  for (const offset of OFFSETS) {
    const data = readFileSync(join(folder, offset + '.json'))
    const { episodes } = parseEvidence(data.toString('utf8'))
    const summary = reduceInterrupt(episodes, offset, seeds)
    const sha256 = createHash('sha256').update(data).digest('hex')
    study.points.push({ ...summary, sha256 })
    console.log(
      offset + ' ms',
      summary.readers
        .map(
          (r) =>
            r.name +
            ' ' +
            r.current +
            '/' +
            r.count +
            ' updated on the first click, median ' +
            r.responseP50 +
            ' ms',
        )
        .join(' · '),
    )
  }
  const file = join(folder, 'index.json')
  if (values.check) {
    if (!identical(study, JSON.parse(readFileSync(file, 'utf8'))))
      throw new Error('Outdated intervention summary')
  } else writeFileSync(file, JSON.stringify(study, null, 2) + '\n', { flag: 'wx' })
  console.log(
    'Verified ' +
      seeds.length * READERS.length * OFFSETS.length +
      ' unranked intervention trials in ' +
      folder,
  )
}

if (values.host) await serve()
else await run()
