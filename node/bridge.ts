import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { z } from 'zod'
import { type Agent, EndSession, InvalidAction } from '../src/agents/protocol'
import { DECISION, HEIGHT, WIDTH, turnNumber, STREAM_DECISION } from '../src/core/spec'
import { createGateway, type Gateway } from './adapters'
import { HTTP_FRAME } from './frame'

const identity = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9-]{0,31}$/),
  session: z.string().uuid(),
})
const requestShape = HTTP_FRAME.omit({ protocol: true, width: true, height: true }).extend({
  key: identity.shape.key,
  turn: turnNumber.optional(),
})
const media: Record<string, string> = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.csv': 'text/csv',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
}
async function payload(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const b of req) {
    bytes += b.length
    if (bytes > 3_100_000) throw new Error('Payload too large')
    chunks.push(b)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

/** A local-only same-origin bridge. No user-specified URL, headers or path reach fetch. */
export function makeBridge(gateways: Map<string, Gateway>, root = resolve('dist')) {
  const token = randomBytes(32).toString('hex')
  const sessions = new Map<
    string,
    { agent: Agent; used: number; busy: boolean; count: number; lastFrameMs: number }
  >()
  const release = (id: string) => {
    sessions.get(id)?.agent.stream?.close()
    sessions.delete(id)
  }
  const reap = () => {
    for (const [k, v] of sessions) if (!v.busy && Date.now() - v.used > 120000) release(k)
  }
  const server = createServer(async (req, res) => {
    const address = server.address()
    const host = address && typeof address === 'object' ? '127.0.0.1:' + address.port : ''
    const json = (code: number, data: unknown) => {
      if (!res.destroyed)
        res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
    }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'",
    )
    if (!host || req.headers.host !== host)
      return json(403, { error: 'Use the printed loopback address' })
    try {
      const path = new URL(req.url ?? '/', 'http://' + host).pathname
      if (path.startsWith('/api/')) {
        if (req.headers['x-divebench-token'] !== token)
          return json(403, { error: 'Invalid session' })
        if (path === '/api/agents' && req.method === 'GET')
          return json(
            200,
            [...gateways].map(([key, g]) => ({
              key,
              info: g.info,
              ...(g.prices?.input === 0 && g.prices.output === 0 ? { unmetered: true } : {}),
            })),
          )
        if (
          !['/api/act', '/api/observe', '/api/close'].includes(path) ||
          req.method !== 'POST' ||
          req.headers.origin !== 'http://' + host ||
          req.headers['content-type'] !== 'application/json'
        )
          return json(403, { error: 'Invalid request' })
        const data = await payload(req)
        if (path === '/api/close') {
          const { key, session } = identity.parse(data)
          release(key + '/' + session)
          return json(200, { closed: true })
        }
        const p = requestShape.parse(data)
        const cfg = gateways.get(p.key)
        if (!cfg) return json(404, { error: 'Unknown agent' })
        const id = p.key + '/' + p.session
        const frame = {
          width: WIDTH,
          height: HEIGHT,
          instruction: p.instruction,
          elapsedMs: p.elapsedMs,
          png: () => p.image,
          pixels: (): never => {
            throw new Error('PNG-only bridge')
          },
        } as const
        reap()
        if (path === '/api/observe') {
          const active = sessions.get(id)
          if (
            !active?.busy ||
            active.count !== p.turn ||
            !active.agent.stream?.writable() ||
            p.elapsedMs < active.lastFrameMs + 20
          )
            return json(202, { sent: false })
          active.agent.stream.send(frame)
          active.lastFrameMs = p.elapsedMs
          return json(200, { sent: true })
        }
        if (!sessions.has(id) && sessions.size >= 128)
          return json(429, { error: 'Too many sessions' })
        const state = sessions.get(id) ?? {
          agent: createGateway(cfg),
          used: Date.now(),
          busy: false,
          count: 0,
          lastFrameMs: -20,
        }
        if (state.busy || state.count >= 1024) return json(429, { error: 'Session limit' })
        if (
          state.agent.stream
            ? p.turn !== state.count + 1 || p.elapsedMs < state.lastFrameMs + 20
            : p.turn !== undefined
        )
          return json(400, { error: 'Invalid turn' })
        state.busy = true
        state.used = Date.now()
        state.count++
        state.lastFrameMs = p.elapsedMs
        sessions.set(id, state)
        const control = new AbortController()
        const timer = setTimeout(() => control.abort(), 75000)
        res.on('close', () => control.abort())
        try {
          const result = await state.agent.decide(frame, control.signal)
          return json(200, (state.agent.stream ? STREAM_DECISION : DECISION).parse(result))
        } catch (e) {
          if (e instanceof EndSession) return json(200, { stopped: true, usage: e.usage })
          if (e instanceof InvalidAction) return json(200, { invalid: true, usage: e.usage })
          return json(502, { error: 'Agent unavailable or invalid decision' })
        } finally {
          clearTimeout(timer)
          state.busy = false
        }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD')
        return json(405, { error: 'Unsupported request' })
      const file = resolve(root, path === '/' ? 'index.html' : '.' + decodeURIComponent(path))
      const mime = media[extname(file)]
      if (!file.startsWith(root + sep) || !mime) return json(404, { error: 'Not found' })
      const body = await readFile(file)
      const data =
        file === resolve(root, 'index.html')
          ? body
              .toString('utf8')
              .replace('</head>', '<meta name="divebench-bridge" content="' + token + '"></head>')
          : body
      res.writeHead(200, { 'Content-Type': mime }).end(req.method === 'HEAD' ? undefined : data)
    } catch (e) {
      if (e instanceof z.ZodError || e instanceof SyntaxError)
        return json(400, { error: 'Invalid payload' })
      return json(404, { error: 'Not found' })
    }
  })
  server.requestTimeout = 80000
  const cleanup = setInterval(reap, 30000)
  cleanup.unref()
  server.on('close', () => {
    clearInterval(cleanup)
    for (const key of sessions.keys()) release(key)
  })
  return server
}
