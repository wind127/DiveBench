import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createReadStream, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { parseArgs } from 'node:util'

const { values: args } = parseArgs({
  options: {
    agent: { type: 'string' },
    suite: { type: 'string' },
    weights: { type: 'string' },
    llama: { type: 'string' },
    out: { type: 'string' },
    resume: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
})
const help =
  'node experiments/local.mjs --agent qwen|owl|venus --suite realtime|extended|json|menu|restart --weights DIR --llama PATH --out runs/file.json [--resume]'
if (args.help) {
  console.log(help)
  process.exit(0)
}
const matrix = JSON.parse(readFileSync(new URL('./models.json', import.meta.url), 'utf8'))
const model = matrix.models.find((row) => row.alias === args.agent)
if (
  !model ||
  !['realtime', 'extended', 'json', 'menu', 'restart'].includes(args.suite) ||
  !args.weights ||
  !args.llama ||
  !args.out
)
  throw new Error(help)
const study = ['menu', 'restart'].includes(args.suite)
if (study && args.resume) throw new Error('The supplementary experiment requires a fresh run')
const config = 'examples/' + model.alias + (args.suite === 'json' ? '' : '-schema') + '.json'
const adapter = JSON.parse(readFileSync(config, 'utf8'))[model.alias]
const host = '127.0.0.1'
const port = 17631
const base = 'http://' + host + ':' + port
if (adapter.endpoint !== base + '/v1/chat/completions' || adapter.keyEnv || adapter.kind !== 'chat')
  throw new Error('Expected a local unauthenticated chat config')
if (existsSync(args.out) || existsSync(args.out + '.ndjson') !== !!args.resume)
  throw new Error('Choose a fresh output path or resume an unfinished checkpoint')
mkdirSync(dirname(args.out), { recursive: true })

async function checkedFile(key) {
  const file = resolve(args.weights, model[key])
  const hash = createHash('sha256')
  for await (const data of createReadStream(file)) hash.update(data)
  if (hash.digest('hex') !== model[key + 'Sha256'])
    throw new Error('Model file does not match the recorded digest for ' + key)
  return file
}
const weights = await checkedFile('weights')
const projector = await checkedFile('projector')
const test = createServer()
test.listen(port, host)
await once(test, 'listening')
await new Promise((resolve) => test.close(resolve))

const flags = [
  '-m',
  weights,
  '--mmproj',
  projector,
  '--host',
  host,
  '--port',
  String(port),
  '-c',
  '3072',
  '-np',
  '1',
  '-ngl',
  '99',
  '--device',
  'Vulkan0',
  '-t',
  '4',
  '--cache-ram',
  '512',
  '--jinja',
  '--no-ui',
  '--no-agent',
  '--cors-origins',
  base,
  '--alias',
  adapter.model,
]
const server = spawn(resolve(args.llama), flags, {
  windowsHide: true,
  stdio: ['ignore', 'ignore', 'pipe'],
})
let tail = ''
server.stderr.setEncoding('utf8')
server.stderr.on('data', (chunk) => {
  tail = (tail + chunk).slice(-1200)
})
let child
const end = () => {
  child?.kill()
  if (server.exitCode === null) server.kill()
}
process.once('SIGINT', end)
process.once('SIGTERM', end)
async function command(flags, allowWarmupErrors = false) {
  child = spawn(process.execPath, flags, {
    windowsHide: true,
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  const [code] = await once(child, 'close')
  child = undefined
  if (code !== 0 && !allowWarmupErrors) throw new Error('Runner exited with ' + code)
}
async function ready() {
  const limit = Date.now() + 120000
  while (Date.now() < limit) {
    if (server.exitCode !== null || server.signalCode !== null)
      throw new Error('Server stopped during startup')
    try {
      const response = await fetch(base + '/v1/models', { signal: AbortSignal.timeout(2500) })
      if (response.ok && (await response.json()).data.some((item) => item.id === adapter.model))
        return
    } catch {}
    await pause(500)
  }
  throw new Error('Server readiness timeout')
}
try {
  await once(server, 'spawn')
  await ready()
  console.log('Warming up ' + adapter.model + ' on seed 42')
  const options = ['--config', config, '--agents', model.alias]
  await command(['--import', 'tsx', 'node/warmup.ts', ...options], args.suite === 'json')
  if (server.exitCode !== null) throw new Error('Server stopped before test')
  if (study)
    await command([
      '--import',
      'tsx',
      'experiments/' + args.suite + '.ts',
      '--agent',
      model.alias,
      '--out',
      args.out,
    ])
  else
    await command([
      'divebench.mjs',
      'run',
      ...options,
      '--suite',
      args.suite,
      '--out',
      args.out,
      ...(args.suite === 'extended' ? ['--seed-break', '45000'] : []),
      ...(args.resume ? ['--resume'] : []),
    ])
  if (server.exitCode !== null)
    throw new Error('Server stopped unexpectedly. Review the trial log.')
} catch (error) {
  if (tail) console.error(tail)
  throw error
} finally {
  end()
  process.removeListener('SIGINT', end)
  process.removeListener('SIGTERM', end)
}
