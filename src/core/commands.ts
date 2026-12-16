import type { Command, Input, Point } from './spec'
type Scheduled = { offset: number; input: Input }
function lerp(a: Point, b: Point, u: number): Point {
  return { x: Math.round(a.x + (b.x - a.x) * u), y: Math.round(a.y + (b.y - a.y) * u) }
}
/** Commands never supply an absolute timestamp. Drags preserve the model's waypoints. */
export function expand(actions: Command[], delayMs: number) {
  const steps: Scheduled[] = []
  let offset = actions.some((a) => a.type !== 'wait') ? delayMs : 0
  for (const a of actions) {
    if (a.type === 'wait') {
      offset += a.ms
      continue
    }
    if (a.type === 'drag') {
      const duration = a.durationMs ?? 280
      const segments = a.path.length - 1
      const samples = Math.max(1, Math.ceil(duration / 32 / segments))
      steps.push({ offset, input: { type: 'down', ...a.path[0]! } })
      for (let i = 0; i < segments; i++)
        for (let j = 1; j <= samples; j++) {
          const p = lerp(a.path[i]!, a.path[i + 1]!, j / samples)
          const at = offset + Math.round((duration * (i + j / samples)) / segments)
          steps.push({ offset: at, input: { type: 'move', ...p } })
        }
      offset += duration
      steps.push({ offset, input: { type: 'up', ...a.path.at(-1)! } })
    } else {
      steps.push({ offset, input: a })
    }
  }
  return { steps, duration: offset }
}
