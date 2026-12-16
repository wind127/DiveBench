import { HEIGHT, type Point, WIDTH } from '../core/spec'

export type Tag = Point & { w: number }
const bounds = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

/** Keep spectator labels below the instruction and clear of both pointer heads. */
export function positionTag(
  p: Point,
  lane: number,
  w: number,
  pointers: Point[],
  occupied: Tag[],
  target?: Point & { radius: number },
): Tag {
  const left = p.x - w - 3,
    right = p.x + 3
  const xs = (lane === 0 ? [left, right] : [right, left]).map((x) => bounds(x, 6, WIDTH - 6 - w))
  const ys = [35, -39, 73, -77, 111, -115, 149, -153].map((dy) => bounds(p.y + dy, 61, HEIGHT - 38))
  for (let y = 61; y <= HEIGHT - 38; y += 37) ys.push(y)
  for (const y of ys)
    for (const x of xs) {
      if (
        occupied.some((b) => x + w + 4 > b.x && x < b.x + b.w + 4 && y + 36 > b.y && y < b.y + 36)
      )
        continue
      if (
        pointers.some(
          (q) =>
            x < q.x + 30 &&
            x + w > q.x - 30 &&
            y < q.y + 34 &&
            y + 32 > q.y - (q.y > HEIGHT - 34 ? 34 : 5),
        )
      )
        continue
      if (
        target &&
        Math.hypot(target.x - bounds(target.x, x, x + w), target.y - bounds(target.y, y, y + 32)) <=
          target.radius + 5
      )
        continue
      return { x, y, w }
    }
  throw new Error('Cannot place two cursor labels')
}

/** Keep full names in evidence and accessible tables, even for paired desktop pilots. */
export function visibleName(name: string, names: string[]) {
  return names.length === 2 && names.every((n) => n.startsWith('Playwright '))
    ? name.slice('Playwright '.length) || name
    : name
}
