import {
  type AgentInfo,
  COST,
  DECISION,
  DEFAULT_ENV,
  type Environment,
  STREAM_DECISION,
} from '../core/spec'
import { type Agent, EndSession, InvalidAction, type Observation } from '../agents/protocol'
import { createPilot, PILOT_NAMES, PILOTS, trainReader, type Reader } from '../agents/vision'
import { type SurfaceFactory } from '../render/sensor'
import { z } from 'zod'
import { AGENT_INFO } from '../core/spec'

export const browserSurface: SurfaceFactory = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return {
    context: canvas.getContext('2d', { willReadFrequently: true })!,
    png: () => canvas.toDataURL('image/png'),
  }
}
export const envFor = (delayMs: number, manual: boolean): Environment => ({
  ...DEFAULT_ENV,
  surface: manual ? 'desktop' : 'canvas-browser',
  clock: 'wall',
  delayMs: manual ? 0 : delayMs,
})
let reader: Reader | undefined
export function getReader() {
  return (reader ??= trainReader(browserSurface))
}
export type Option = { key: string; info: AgentInfo; unmetered?: boolean }
export const basics: Option[] = PILOTS.map((key) => ({
  key,
  info: { name: PILOT_NAMES[key], kind: 'vision', version: '1.0.0' },
}))
const bridge = document.querySelector<HTMLMetaElement>('meta[name=divebench-bridge]')?.content
const headers = new Headers({ 'Content-Type': 'application/json' })
if (bridge) headers.set('x-divebench-token', bridge)
export async function agents(): Promise<Option[]> {
  if (!bridge) return basics
  const res = await fetch('/api/agents', { headers })
  if (!res.ok) throw new Error('Bridge unavailable')
  return [
    ...basics,
    ...z
      .array(z.object({ key: z.string(), info: AGENT_INFO, unmetered: z.boolean().optional() }))
      .parse(await res.json()),
  ]
}

export function webAgent(o: Option, delayMs: number): Agent {
  const key = PILOTS.find((p) => p === o.key)
  if (key) return createPilot(key, getReader(), delayMs)
  if (!bridge) throw new Error('Local bridge not enabled')
  const session = crypto.randomUUID()
  const live = o.info.kind === 'stream'
  let turn = 0,
    posting = false,
    active = false
  const body = (f: Observation) =>
    JSON.stringify({
      key: o.key,
      session,
      elapsedMs: f.elapsedMs,
      instruction: f.instruction,
      image: f.png(),
      ...(live ? { turn } : {}),
    })
  const stream = live
    ? {
        writable: () => active && !posting,
        send(f: Observation) {
          posting = true
          // Backpressure skips intermediate observations. The bridge rejects stale turns.
          void fetch('/api/observe', { method: 'POST', headers, body: body(f) })
            .then((r) => r.body?.cancel())
            .catch(() => {})
            .finally(() => {
              posting = false
            })
        },
        close() {
          active = false
          void fetch('/api/close', {
            method: 'POST',
            headers,
            keepalive: true,
            body: JSON.stringify({ key: o.key, session }),
          }).catch(() => {})
        },
      }
    : undefined
  return {
    info: o.info,
    unmetered: o.unmetered,
    stream,
    async decide(f, signal) {
      ++turn
      active = true
      const res = await fetch('/api/act', { method: 'POST', headers, signal, body: body(f) })
      active = false
      if (!res.ok) throw new Error('No decision from local agent')
      const data = await res.json()
      if (data.stopped) throw new EndSession('Model stopped', COST.parse(data.usage))
      if (data.invalid) throw new InvalidAction(COST.parse(data.usage))
      return (live ? STREAM_DECISION : DECISION).parse(data)
    },
  }
}
