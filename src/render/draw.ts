import type { Point } from '../core/spec'

export type Context = CanvasRenderingContext2D
export const FACE = 'DiveSans'
export const ink = '#142649'
export const muted = '#506785'
export const blue = '#315cf6'
export function rect(
  c: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string | CanvasGradient,
  r = 0,
  stroke?: string,
  line = 1,
) {
  c.beginPath()
  if (r) c.roundRect(x, y, w, h, r)
  else c.rect(x, y, w, h)
  c.fillStyle = fill
  c.fill()
  if (stroke) {
    c.lineWidth = line
    c.strokeStyle = stroke
    c.stroke()
  }
}
export function circle(
  c: Context,
  x: number,
  y: number,
  r: number,
  fill?: string | CanvasGradient,
  stroke?: string,
  width = 1,
) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (stroke) {
    c.lineWidth = width
    c.strokeStyle = stroke
    c.stroke()
  }
}
export function segment(
  c: Context,
  x: number,
  y: number,
  x2: number,
  y2: number,
  color: string,
  width = 1,
) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(x2, y2)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
export function text(
  c: Context,
  value: string,
  x: number,
  y: number,
  size: number,
  color = ink,
  weight = 600,
  align: CanvasTextAlign = 'left',
) {
  c.font = weight + ' ' + size + 'px ' + FACE + ', sans-serif'
  c.textAlign = align
  c.textBaseline = 'middle'
  c.fillStyle = color
  c.fillText(value, x, y)
}
export function glow(c: Context, x: number, y: number, r: number, color: string) {
  const grad = c.createRadialGradient(x, y, 0, x, y, r)
  grad.addColorStop(0, color)
  grad.addColorStop(1, color.slice(0, 7) + '00')
  circle(c, x, y, r, grad)
}
export function path(c: Context, points: Point[], color: string, width = 2, dash: number[] = []) {
  if (points.length < 2) return
  c.save()
  c.beginPath()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.setLineDash(dash)
  c.moveTo(points[0]!.x, points[0]!.y)
  for (const p of points.slice(1)) c.lineTo(p.x, p.y)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
  c.restore()
}
