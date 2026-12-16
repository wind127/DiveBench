import { HEIGHT, WIDTH } from '../core/spec'
import type { Trial } from '../core/engine'
import type { Observation } from '../agents/protocol'
import type { Context } from './draw'
import { drawScreen, paintBackdrop } from './screen'

export type Surface = { context: Context; png: () => string }
export type SurfaceFactory = (width: number, height: number) => Surface
export type Sensor = (trial: Trial) => Observation

/** One render surface per agent. Read the required representation before the next capture. */
export function makeSensor(factory: SurfaceFactory): Sensor {
  const screen = factory(WIDTH, HEIGHT)
  let backdrop: Surface | undefined
  return (t) => {
    if (t.settings.task === 'tracking' && !backdrop) {
      backdrop = factory(WIDTH, HEIGHT)
      paintBackdrop(backdrop.context)
    }
    drawScreen(screen.context, t, backdrop?.context.canvas)
    let pixels: Uint8ClampedArray | undefined
    let png: string | undefined
    return Object.freeze({
      width: WIDTH,
      height: HEIGHT,
      elapsedMs: t.now,
      instruction: t.instruction,
      pixels: () => (pixels ??= screen.context.getImageData(0, 0, WIDTH, HEIGHT).data),
      png: () => (png ??= screen.png()),
    })
  }
}
