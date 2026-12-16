import { z } from 'zod'
import type { Observation } from '../src/agents/protocol'
import { HEIGHT, WIDTH, VERSION, timeValue, turnNumber } from '../src/core/spec'

export const HTTP_FRAME = z.strictObject({
  protocol: z.literal(VERSION),
  session: z.string().uuid(),
  width: z.literal(WIDTH),
  height: z.literal(HEIGHT),
  elapsedMs: timeValue,
  instruction: z.string().min(1).max(256),
  image: z
    .string()
    .max(3_000_000)
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/),
})
export const STREAM_FRAME = HTTP_FRAME.extend({ turn: turnNumber })
export function wireFrame(f: Observation, session: string): z.infer<typeof HTTP_FRAME> {
  return {
    protocol: VERSION,
    session,
    width: f.width,
    height: f.height,
    elapsedMs: f.elapsedMs,
    instruction: f.instruction,
    image: f.png(),
  }
}
