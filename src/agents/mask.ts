import type { Agent, Observation } from './protocol'
import { HEIGHT, WIDTH } from '../core/spec'

export const MASK_ID = 'instruction-mask-v1' as const
export const MASK = { x: 44, y: 8, width: 800, height: 40, fill: '#0e2348' } as const

/** Fixed, task-independent area within the read-only banner. No access to widgets or answers. */
export function maskPixels(pixels: Uint8ClampedArray) {
  if (pixels.length !== WIDTH * HEIGHT * 4)
    throw new Error('Expected RGBA pixels from the DiveBench viewport')
  const copy = new Uint8ClampedArray(pixels)
  for (let y = MASK.y; y < MASK.y + MASK.height; y++) {
    for (let x = MASK.x; x < MASK.x + MASK.width; x++) {
      const p = (y * WIDTH + x) * 4
      copy[p] = 14
      copy[p + 1] = 35
      copy[p + 2] = 72
      copy[p + 3] = 255
    }
  }
  return copy
}

type Encode = (pixels: Uint8ClampedArray, width: number, height: number) => string
export function maskedObservation(frame: Observation, encode: Encode): Observation {
  let image: string | undefined
  let pixels: Uint8ClampedArray | undefined
  const read = () => (pixels ??= maskPixels(frame.pixels()))
  return Object.freeze({
    width: frame.width,
    height: frame.height,
    elapsedMs: frame.elapsedMs,
    instruction: frame.instruction,
    pixels: read,
    png: () => (image ??= encode(read(), frame.width, frame.height)),
  })
}
export function maskInstruction(agent: Agent, encode: Encode): Agent {
  if (agent.stream) throw new Error('The visual treatment requires a single-frame controller')
  return {
    info: { ...agent.info, name: agent.info.name + ' masked', view: MASK_ID },
    unmetered: agent.unmetered,
    decide: (frame, signal) => agent.decide(maskedObservation(frame, encode), signal),
  }
}
