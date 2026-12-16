import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import type { z } from 'zod'
import { STREAM_REPLY, type STREAM_DECISION } from '../src/core/spec'
import type { Agent, Observation } from '../src/agents/protocol'
import type { Gateway } from './adapters'
import { wireFrame } from './frame'

type Reply = z.infer<typeof STREAM_DECISION>
type Pending = {
  resolve: (r: Reply) => void
  reject: (err: Error) => void
  clear: () => void
  sent: Set<number>
}

/** One connection per episode. Send newer frames until the agent commits one decision. */
export function createStream(cfg: Gateway): Agent {
  const session = randomUUID()
  let socket: WebSocket | undefined
  let pending: Pending | undefined
  let turn = 0
  let closed = false
  const fail = (message: string) => {
    const job = pending
    pending = undefined
    if (job) {
      job.clear()
      job.reject(new Error(message))
    }
  }
  const writable = () =>
    !!pending &&
    !closed &&
    socket?.readyState === WebSocket.OPEN &&
    socket.bufferedAmount < 512 * 1024
  function send(frame: Observation) {
    if (!pending || !socket || socket.readyState !== WebSocket.OPEN || closed)
      throw new Error('Stream is not open')
    const payload = JSON.stringify({ ...wireFrame(frame, session), turn })
    socket.send(payload)
    pending.sent.add(frame.elapsedMs)
  }
  function close() {
    if (closed) return
    closed = true
    fail('Stream closed')
    if (!socket) return
    if (socket.readyState === WebSocket.CONNECTING) socket.terminate()
    else if (socket.readyState === WebSocket.OPEN) {
      socket.close(1000)
      const timer = setTimeout(() => socket?.terminate(), 1000)
      timer.unref()
      socket.once('close', () => clearTimeout(timer))
    }
  }
  function connect(frame: Observation) {
    const ws = new WebSocket(cfg.endpoint, {
      followRedirects: false,
      perMessageDeflate: false,
      maxPayload: 1024 * 1024,
      handshakeTimeout: 75000,
      headers: cfg.token ? { Authorization: 'Bearer ' + cfg.token } : {},
    })
    socket = ws
    ws.once('open', () => {
      if (!pending || closed) return
      try {
        send(frame)
      } catch {
        fail('Could not send initial camera frame')
      }
    })
    ws.on('message', (bytes, binary) => {
      if (!pending || closed) return
      try {
        if (binary) throw new Error('Expected JSON text')
        const reply = STREAM_REPLY.parse(JSON.parse(bytes.toString()))
        if (reply.turn < turn) return
        if (reply.turn !== turn || !pending.sent.has(reply.frameMs))
          throw new Error('Unknown turn or frame')
        const job = pending
        pending = undefined
        job.clear()
        job.resolve({ frameMs: reply.frameMs, actions: reply.actions, usage: reply.usage })
      } catch {
        fail('Invalid streaming decision or frame reference')
      }
    })
    ws.on('error', () => fail('Streaming endpoint unavailable'))
    ws.once('close', () => {
      closed = true
      fail('Streaming endpoint disconnected')
    })
  }
  return {
    info: cfg.info,
    unmetered: cfg.prices?.input === 0 && cfg.prices.output === 0,
    stream: { writable, send, close },
    decide(frame, signal) {
      if (pending || closed || signal.aborted)
        throw new Error('Streaming controller is unavailable')
      ++turn
      return new Promise<Reply>((resolve, reject) => {
        const abort = () => {
          fail('Stream interrupted')
          close()
        }
        pending = {
          resolve,
          reject,
          sent: new Set(),
          clear: () => signal.removeEventListener('abort', abort),
        }
        signal.addEventListener('abort', abort, { once: true })
        try {
          if (socket) send(frame)
          else connect(frame)
        } catch {
          fail('Could not start a camera turn')
        }
      })
    },
  }
}
