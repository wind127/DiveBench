import test from 'node:test'
import assert from 'node:assert/strict'
import { stream } from '../src/core/course'
import { HEIGHT, WIDTH, type Point } from '../src/core/spec'
import { positionTag, visibleName } from '../src/web/cursors'

test('two cursor labels stay apart, inside the viewport and out of the header', () => {
  const random = stream(982)
  const point = () => ({ x: Math.floor(random() * WIDTH), y: Math.floor(random() * HEIGHT) })
  const edge = [
    { x: 0, y: 0 },
    { x: 959, y: 0 },
    { x: 959, y: 539 },
    { x: 0, y: 539 },
    { x: 600, y: 411 },
  ]
  const cases: [Point, Point][] = edge.flatMap((a) => edge.map((b): [Point, Point] => [a, b]))
  for (let i = 0; i < 5000; i++) {
    const first = point()
    cases.push([first, i % 2 ? first : point()])
  }
  for (const heads of cases) {
    const target = { ...(random() > 0.5 ? point() : heads[0]), radius: 36 }
    const a = positionTag(heads[0], 0, 218, heads, [], target)
    const b = positionTag(heads[1], 1, 250, heads, [a], target)
    assert.ok(a.x + a.w + 4 <= b.x || b.x + b.w + 4 <= a.x || a.y + 36 <= b.y || b.y + 36 <= a.y)
    for (const tag of [a, b]) {
      assert.ok(tag.y >= 61 && tag.y + 32 <= HEIGHT - 6 && tag.x >= 6 && tag.x + tag.w <= WIDTH - 6)
      const dx = Math.max(0, tag.x - target.x, target.x - tag.x - tag.w)
      const dy = Math.max(0, tag.y - target.y, target.y - tag.y - 32)
      assert.ok(Math.hypot(dx, dy) > target.radius)
      for (const p of heads)
        assert.ok(p.x < tag.x || p.x > tag.x + tag.w || p.y < tag.y || p.y > tag.y + 32)
    }
  }
})

test('desktop tags shorten a shared prefix only for a pair', () => {
  const pair = ['Playwright Vector', 'Playwright Pixel']
  assert.equal(visibleName(pair[1]!, pair), 'Pixel')
  assert.equal(visibleName(pair[0]!, [pair[0]!]), 'Playwright Vector')
  assert.equal(visibleName(pair[1]!, ['Pixel', pair[1]!]), 'Playwright Pixel')
})
