import type { Agent, Observation } from './protocol'
import type { Command, Decision, Point } from '../core/spec'
import type { SurfaceFactory } from '../render/sensor'

/** Each policy sees only RGBA + the human-readable instruction. The visual vocabulary is public. */
export const PILOTS = ['vector', 'pixel', 'anchor'] as const
export type Pilot = (typeof PILOTS)[number]
export const PILOT_NAMES: Record<Pilot, string> = {
  vector: 'Vector',
  pixel: 'Pixel',
  anchor: 'Anchor',
}
export const PILOT_NOTES: Record<Pilot, string> = {
  vector: 'Predicts motion from two screenshots and re-reads each instruction.',
  pixel: 'Acts on the current screenshot without motion prediction.',
  anchor: 'Keeps the initial routing instruction when the user changes direction.',
}
const vocabulary =
  `Audio Photos Notes File Edit View Export Import Share Transform Insert Arrange Guides Zoom Panels
PDF HTML SVG Text Image Table Link Email Print Rotate Mirror Flip Shape Chart Line Front Back Group
Center Grid Ruler Fit Wide Actual Layers Styles History New Archive Code Submit Coral Delta Lunar Pine
Prepare Later Skip Upgrade Cancel`
    .split(/\s+/)
    .concat(['Sign in', 'Save copy'])
const patchWidth = 124,
  patchHeight = 32
type Glyph = { word: string; mask: Uint8Array }
export type VisualButton = Point & { label: string; width: number; focused: boolean }

function inkMask(pixels: Uint8ClampedArray, stride: number, x: number, y: number) {
  const mask = new Uint8Array(patchWidth * patchHeight)
  for (let row = 0; row < patchHeight; row++) {
    let i = ((y + row) * stride + x) * 4
    for (let col = 0; col < patchWidth; col++, i += 4)
      mask[row * patchWidth + col] = Number(pixels[i + 1]! < 130)
  }
  return mask
}

export function trainReader(factory: SurfaceFactory) {
  const c = factory(patchWidth, patchHeight).context
  const samples: Glyph[] = vocabulary.map((word) => {
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, patchWidth, patchHeight)
    c.textBaseline = 'middle'
    c.textAlign = 'center'
    c.fillStyle = '#142649'
    c.font = '700 20px DiveSans, sans-serif'
    c.fillText(word, patchWidth / 2, patchHeight / 2)
    return {
      word,
      mask: inkMask(c.getImageData(0, 0, patchWidth, patchHeight).data, patchWidth, 0, 0),
    }
  })
  // Nearest binary template. Ignore ambiguous, occluded or free-form user text.
  return (pixels: Uint8ClampedArray, stride: number, x: number, y: number) => {
    const mask = inkMask(pixels, stride, x - patchWidth / 2, y - patchHeight / 2)
    let best = 115,
      word = ''
    for (const sample of samples) {
      let d = 0
      for (let i = 0; i < mask.length && d < best; i++) d += sample.mask[i]! ^ mask[i]!
      if (d < best) {
        best = d
        word = sample.word
      }
      if (!d) break
    }
    return word
  }
}
export type Reader = ReturnType<typeof trainReader>

export function readButtons(f: Observation, read: Reader) {
  const pixels = f.pixels()
  const stride = f.width
  function border(x: number, y: number) {
    const i = (y * stride + x) * 4
    const r = pixels[i]!,
      g = pixels[i + 1]!,
      b = pixels[i + 2]!
    if (r === 145 && g === 170 && b === 210) return 1
    if (r === 49 && g === 92 && b === 246) return 2
    return 0
  }
  const items: VisualButton[] = []
  // Detect a long top edge and trace the two sides, independent of button position.
  for (let y = 60; y < f.height - 40; y++) {
    for (let x = 2; x < stride - 100; x += 4) {
      const color = border(x, y)
      if (!color || border(x, y - 1) || border(x + 84, y) !== color || border(x + 84, y + 4))
        continue
      let left = x,
        right = x + 84
      while (left > 0 && border(left - 1, y)) left--
      while (right < stride - 1 && border(right + 1, y)) right++
      const cx = Math.round((left + right + 1) / 2)
      if (border(cx, y - 1) || !border(cx, y + 1)) continue
      let bottom = y + 36
      while (bottom < f.height && !border(cx, bottom)) bottom++
      if (bottom >= f.height || bottom - y > 108) continue
      const cy = Math.round((y + bottom + 2) / 2)
      let edge = left + 4
      while (edge > left - 18 && !border(edge, cy)) edge--
      if (!border(edge, cy)) continue
      const width = (cx - edge + 1) * 2
      const label = read(pixels, stride, cx, cy)
      if (label) items.push({ x: cx, y: cy, label, width, focused: color === 2 })
      x = right
    }
  }
  return items
}

export function locateSignal(frame: Observation): Point | undefined {
  const pixels = frame.pixels()
  let sx = 0,
    sy = 0,
    n = 0
  for (let y = 60; y < frame.height; y += 2) {
    for (let x = 0; x < frame.width; x += 2) {
      const i = 4 * (y * frame.width + x)
      if (pixels[i] === 255 && pixels[i + 1] === 220 && pixels[i + 2] === 81) {
        sx += x
        sy += y
        n++
      }
    }
  }
  return n >= 64 ? { x: Math.round(sx / n), y: Math.round(sy / n) } : undefined
}

const idle = (ms = 80): Command => ({ type: 'wait', ms })
const hit = (p?: Point): Command => (p ? { type: 'click', x: p.x, y: p.y } : idle())

export function createPilot(
  name: Pilot,
  read: Reader,
  deliveryDelay: number | ((frame: Observation) => number),
): Agent {
  let previous: (Point & { at: number }) | undefined
  let firstRoute: string | undefined
  let typed = false
  function policy(f: Observation): Command {
    const s = f.instruction
    if (s.includes('Wait for') || s.includes('Preparing the copy')) {
      previous = undefined
      return idle()
    }
    if (s.includes('glowing target')) {
      const p = locateSignal(f)
      if (!p) return idle()
      const delayMs = typeof deliveryDelay === 'number' ? deliveryDelay : deliveryDelay(f)
      const last = previous
      previous = { ...p, at: f.elapsedMs }
      if (name !== 'vector' || delayMs < 80) return hit(p)
      if (!last || f.elapsedMs === last.at || Math.hypot(last.x - p.x, last.y - p.y) > 170)
        return idle()
      const factor = delayMs / (f.elapsedMs - last.at)
      const x = p.x + Math.round((p.x - last.x) * factor)
      const y = p.y + Math.round((p.y - last.y) * factor)
      return hit(x > 0 && y > 0 && x < f.width && y < f.height ? { x, y } : p)
    }
    const buttons = readButtons(f, read)
    const find = (word: string) => buttons.find((b) => b.label === word)
    if (s.startsWith('Drag')) {
      const from = buttons.find((b) => b.x < f.width / 2 && b.label)
      const to = from && buttons.find((b) => b.x > f.width / 2 && b.label === from.label)
      if (from && to)
        return {
          type: 'drag',
          path: [
            { x: from.x, y: from.y },
            { x: to.x, y: to.y },
          ],
          durationMs: 280,
        }
    }
    if (s.startsWith('Choose ')) {
      for (const label of s.slice(7, -1).split(' > ').reverse())
        if (find(label)) return hit(find(label))
    }
    if (s.startsWith('Click Prepare')) return hit(find('Prepare'))
    if (s.startsWith('Click Save')) return hit(find('Save copy'))
    const dialog = s.match(/pop-up with (\w+)\./)
    if (dialog) return hit(find(dialog[1]!))
    const form = s.match(/select (\w+), enter (\d+)/)
    if (form) {
      if (find('New')) return hit(find('New'))
      if (find(form[1]!)) return hit(find(form[1]!))
      if (typed) return hit(find('Submit'))
      if (find('Code')?.focused) {
        typed = true
        return { type: 'text', text: form[2]! }
      }
      return hit(find('Code'))
    }
    const route = s.match(/dispatch to (\w+)/)
    if (route) {
      firstRoute ??= route[1]!
      return hit(find(name === 'anchor' ? firstRoute : route[1]!))
    }
    return idle(200)
  }
  return {
    info: { name: PILOT_NAMES[name], kind: 'vision', version: '1.0.0' },
    unmetered: true,
    decide(f): Decision {
      return { actions: [policy(f)], usage: { inputTokens: 0, outputTokens: 0, usd: 0 } }
    },
  }
}
