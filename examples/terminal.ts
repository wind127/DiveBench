/** Let a terminal agent answer real HTTP observations without hosting an API. */
import { spawn } from 'node:child_process'
import { randomBytes, randomInt } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { HTTP_FRAME } from '../node/frame'
import { AGENT_INFO, DECISION, SETTINGS } from '../src/core/spec'

const { values } = parseArgs({
  options: {
    name: { type: 'string' },
    task: { type: 'string' },
    seed: { type: 'string' },
    pace: { type: 'string' },
    compact: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
})
if (values.help) {
  console.log(
    'npm run pilot -- [--name Agent] [--seed 42] [--pace standard|extended] [--task menu] [--compact]',
  )
  process.exit(0)
}
if (values.seed !== undefined && !/^\d{1,10}$/.test(values.seed))
  throw new Error('Expected an integer seed')
const opts = SETTINGS.parse({
  seed: values.seed === undefined ? randomInt(2 ** 31) : Number(values.seed),
  task: values.task ?? 'menu',
  pace: values.pace ?? 'extended',
})
const agent = AGENT_INFO.parse({
  name: values.name ?? 'Terminal pilot',
  kind: 'http',
  version: 'terminal-1',
})
const answer = DECISION.extend({ id: z.number().int().positive() })
// A pseudo-terminal can insert cursor escapes or duplicate characters at column 80.
const compact = !!values.compact || !!process.stdout.isTTY
mkdirSync('runs', { recursive: true })
const dir = mkdtempSync(join('runs', 'pilot-'))
const output = join(dir, 'evidence.json')
const config = join(dir, 'local.json')
const path = '/' + randomBytes(16).toString('hex')
let pending: { id: number; response: ServerResponse } | undefined
let count = 0,
  bytes = 0,
  closed = false
const lines = createInterface({ input: process.stdin, terminal: false })
lines.on('line', (line) => {
  try {
    const { id, ...decision } = answer.parse(JSON.parse(line))
    if (!pending || id !== pending.id) {
      console.error('Expired or unknown frame ID. Use the newest FRAME.')
      return
    }
    const { response } = pending
    pending = undefined
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(decision))
  } catch {
    console.error('Invalid decision. Include the current id and a valid actions array.')
  }
})
lines.on('close', () => {
  closed = true
  pending?.response.writeHead(410).end()
  pending = undefined
})
const server = createServer(async (req, res) => {
  if (
    req.url !== path ||
    req.method !== 'POST' ||
    req.headers.origin ||
    req.headers['content-type'] !== 'application/json'
  ) {
    res.writeHead(403).end()
    return
  }
  try {
    const chunks: Buffer[] = []
    let length = 0
    for await (const data of req) {
      length += data.length
      if (length > 3_100_000) throw new Error('Frame too large')
      chunks.push(data)
    }
    const frame = HTTP_FRAME.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    if (res.destroyed) return
    if (closed || (pending && !pending.response.destroyed)) {
      res.writeHead(409).end()
      return
    }
    const pixels = Buffer.from(frame.image.slice('data:image/png;base64,'.length), 'base64')
    bytes += pixels.byteLength
    if (count >= 512 || bytes > 128 * 1024 * 1024) {
      console.error('Terminal recording limit reached. Start another pilot for a new task.')
      res.writeHead(413).end()
      return
    }
    const id = ++count
    const base = join(dir, String(id).padStart(3, '0'))
    const png = (base + '.png').replaceAll('\\', '/')
    const { elapsedMs, instruction, width, height } = frame
    const message = JSON.stringify({ id, png, width, height, elapsedMs, instruction })
    writeFileSync(png, pixels, { flag: 'wx' })
    writeFileSync(base + '.json', message + '\n', { flag: 'wx' })
    pending = { id, response: res }
    res.on('close', () => {
      if (pending?.id === id) pending = undefined
    })
    if (compact) console.log(instruction)
    console.log('FRAME ' + (compact ? JSON.stringify({ id, png }) : message))
  } catch {
    res.writeHead(400).end()
  }
})
server.setTimeout(80000)
server.listen(0, '127.0.0.1')
try {
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No local port')
  const endpoint = 'http://127.0.0.1:' + address.port + path
  writeFileSync(config, JSON.stringify({ pilot: { ...agent, endpoint } }) + '\n', { flag: 'wx' })
  console.log(
    'Open the newest PNG. Use only its pixels and visible instruction. Reply with one line per FRAME.',
  )
  if (compact) console.log('Each PNG has a matching JSON file with the full observation fields.')
  console.log('Reply in this format using the current numeric id and up to 16 actions.')
  console.log('{"id":1,"actions":[{"type":"click","x":300,"y":200}]}')
  console.log('Other supported actions include')
  console.log('{"type":"drag","path":[{"x":240,"y":200},{"x":625,"y":203}],"durationMs":300}')
  console.log(
    '{"type":"text","text":"1234"}  {"type":"key","key":"Enter"}  {"type":"wait","ms":500}',
  )
  console.log(
    'The clock runs while you decide. Tasks advance automatically. Save the results from ' + output,
  )
  const runner = spawn(
    process.execPath,
    [
      'divebench.mjs',
      'run',
      '--config',
      config,
      '--agents',
      'pilot',
      '--pace',
      opts.pace,
      '--seeds',
      String(opts.seed),
      '--delay',
      '0',
      '--out',
      output,
      ...(values.task ? ['--tasks', opts.task] : []),
    ],
    { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true },
  )
  const stop = () => {
    runner.kill()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  const [code] = await once(runner, 'close')
  process.removeListener('SIGINT', stop)
  process.removeListener('SIGTERM', stop)
  process.exitCode = code ?? 1
} finally {
  lines.close()
  process.stdin.pause()
  server.close()
  server.closeAllConnections()
}
