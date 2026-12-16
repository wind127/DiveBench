import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import type { SurfaceFactory } from '../src/render/sensor'
import { screenPng } from './png'

const font = fileURLToPath(
  new URL(
    '../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
    import.meta.url,
  ),
)
if (!GlobalFonts.registerFromPath(font, 'DiveSans'))
  throw new Error('Cannot load the bundled task typeface')

export const nodeSurface: SurfaceFactory = (width, height) => {
  const canvas = createCanvas(width, height)
  const context = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
  return {
    context,
    png: () => screenPng(context.getImageData(0, 0, width, height).data, width, height),
  }
}
