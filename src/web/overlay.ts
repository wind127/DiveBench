import { HEIGHT, WIDTH, type Point } from '../core/spec'
import type { Trial } from '../core/engine'
import type { Lane } from './Stage'
import { type Context, circle, path, rect, text } from '../render/draw'
import { positionTag, type Tag, visibleName } from './cursors'

const colors = ['#42e5ed', '#ff9757']
function cursor(
  c: Context,
  p: Point,
  lane: number,
  name: string,
  onDark: boolean,
  pointers: Point[] = [p],
  placed: Tag[] = [],
  target?: Point & { radius: number },
) {
  const color = colors[lane]!
  c.save()
  c.translate(p.x, p.y)
  c.scale(p.x < 29 ? 1 : p.x > WIDTH - 29 ? -1 : lane === 1 ? -1 : 1, p.y > HEIGHT - 34 ? -1 : 1)
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(7, 30)
  c.lineTo(13, 19)
  c.lineTo(26, 15)
  c.closePath()
  c.fillStyle = color
  c.lineWidth = 2
  c.strokeStyle = onDark ? '#ffffff' : '#102548'
  c.lineJoin = 'round'
  c.shadowColor = '#00000066'
  c.shadowBlur = 8
  c.fill()
  c.stroke()
  c.restore()
  const letters = Array.from(name)
  const label = letters.length > 15 ? letters.slice(0, 14).join('') + '…' : name
  c.font = '800 17px DiveSans'
  const w = Math.ceil(c.measureText(label).width) + 26
  const { x, y } = positionTag(p, lane, w, pointers, placed, target)
  placed.push({ x, y, w })
  c.save()
  c.shadowColor = '#081b3866'
  c.shadowBlur = 6
  rect(c, x, y, w, 32, color, 8)
  c.restore()
  text(c, label, x + w / 2, y + 16, 17, '#0e2240', 800, 'center')
}
export function preview(c: Context, lane: number, name: string, trail: boolean) {
  const right = lane === 1
  const end = right ? { x: 620, y: 186 } : { x: 339, y: 310 }
  const start = right ? { x: 913, y: 326 } : { x: 58, y: 407 }
  c.save()
  if (trail) {
    const g = c.createLinearGradient(start.x, start.y, end.x, end.y)
    g.addColorStop(0, colors[lane] + '11')
    g.addColorStop(1, colors[lane] + 'f2')
    c.lineCap = 'round'
    c.strokeStyle = g
    c.lineWidth = 3
    c.setLineDash([6, 9])
    c.beginPath()
    c.moveTo(start.x, start.y)
    if (right) c.bezierCurveTo(809, 215, 801, 320, end.x + 8, end.y + 7)
    else c.bezierCurveTo(180, 377, 156, 210, end.x - 6, end.y - 6)
    c.stroke()
  }
  c.restore()
  cursor(c, end, lane, name, true)
}

function trace(c: Context, { t }: Lane, index: number, trail: boolean, dark: boolean) {
  const coords = t.inputs.flatMap(({ at, input }) =>
    'x' in input ? [{ at, x: input.x, y: input.y, type: input.type }] : [],
  )
  const last = coords.at(-1)
  if (!last) return
  const color = colors[index]!
  if (trail) {
    const recent = coords.slice(-70)
    for (let i = 1; i < recent.length; i++) {
      const a = recent[i - 1]!,
        b = recent[i]!
      c.save()
      c.globalAlpha = Math.max(0.13, 1 - (t.now - b.at) / 6000)
      path(
        c,
        [a, b],
        dark ? color : index === 0 ? '#0c8eab' : '#d8550d',
        2.8,
        b.type === 'click' ? [5, 7] : [],
      )
      c.restore()
    }
    for (const p of recent.filter((p) => p.type === 'click' || p.type === 'up').slice(-10)) {
      circle(c, p.x, p.y, 4, color, '#07162c', 1)
    }
  }
  if (t.now - last.at < 450 && last.type !== 'move') {
    c.save()
    c.globalAlpha = 1 - (t.now - last.at) / 450
    circle(c, last.x, last.y, 10 + (t.now - last.at) * 0.076, undefined, color, 3)
    c.restore()
  }
  return { last, index }
}
export function overlay(
  c: Context,
  lanes: Lane[],
  indices: number[],
  display: Trial,
  trail: boolean,
) {
  const tracking = display.settings.task === 'tracking'
  const labels: Tag[] = []
  const names = lanes.map((l) => l.agent.name)
  const pointers = indices
    .map((i) => trace(c, lanes[i]!, i, trail, tracking))
    .filter((p) => p !== undefined)
  const heads = pointers.map((p) => p.last)
  for (const { last, index } of pointers)
    cursor(
      c,
      last,
      index,
      visibleName(names[index]!, names),
      tracking,
      heads,
      labels,
      tracking ? display.target : undefined,
    )
}
