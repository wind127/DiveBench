/** A matched first-frame vs latest-frame controller. Run with npm run example:stream. */
import { createCanvas, loadImage } from '@napi-rs/canvas'
import type { IncomingMessage } from 'node:http'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { WebSocketServer, WebSocket } from 'ws'
import type { z } from 'zod'
import { createPilot, trainReader } from '../src/agents/vision'
import { nodeSurface } from '../node/surface'
import { STREAM_FRAME } from '../node/frame'
import { HEIGHT, WIDTH } from '../src/core/spec'

type Frame = z.infer<typeof STREAM_FRAME>

async function decode(frame: Frame) {
  const bytes = Buffer.from(frame.image.slice('data:image/png;base64,'.length), 'base64')
  if (
    !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    bytes.readUInt32BE(16) !== WIDTH ||
    bytes.readUInt32BE(20) !== HEIGHT
  )
    throw new Error('Expected a task PNG')
  const image = await loadImage(bytes)
  const context = createCanvas(WIDTH, HEIGHT).getContext('2d')
  context.drawImage(image, 0, 0)
  const rgba = context.getImageData(0, 0, WIDTH, HEIGHT).data
  return { ...frame, pixels: () => rgba, png: () => frame.image }
}

export function serveExample(port = 17632) {
  const reader = trainReader(nodeSurface)
  const server = new WebSocketServer({
    host: '127.0.0.1',
    port,
    maxPayload: 3_100_000,
    perMessageDeflate: false,
    verifyClient: ({ req }: { req: IncomingMessage }) =>
      !req.headers.origin && (req.url === '/first' || req.url === '/latest'),
  })
  server.on('connection', (socket, request) => {
    const latest = request.url === '/latest'
    const pilot = createPilot('pixel', reader, 0)
    const ac = new AbortController()
    let selected: Frame | undefined
    let turn = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    async function reply(frame: Frame) {
      try {
        const decision = await pilot.decide(await decode(frame), ac.signal)
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ ...decision, turn: frame.turn, frameMs: frame.elapsedMs }))
        }
      } catch {
        socket.close(1007)
      }
    }
    socket.on('message', (data, binary) => {
      try {
        if (binary) throw new Error('Expected JSON')
        const f = STREAM_FRAME.parse(JSON.parse(data.toString()))
        if (f.turn === turn) {
          if (latest && selected) selected = f
          return
        }
        if (f.turn !== turn + 1 || selected) throw new Error('Invalid turn')
        turn = f.turn
        selected = f
        timer = setTimeout(() => {
          const chosen = selected!
          selected = undefined
          void reply(chosen)
        }, 240)
      } catch {
        socket.close(1007)
      }
    })
    socket.on('error', () => socket.terminate())
    socket.once('close', () => {
      ac.abort()
      clearTimeout(timer)
    })
  })
  return server
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  serveExample().once('listening', () =>
    console.log('DiveBench live-frame example on 127.0.0.1:17632'),
  )
}
