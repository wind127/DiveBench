import { type Point, type Settings, type Team, TEAMS, timeScale } from './spec'

export const FILES = ['Audio', 'Photos', 'Notes'] as const
export const MENU = {
  File: {
    Export: ['PDF', 'HTML', 'SVG'],
    Import: ['Text', 'Image', 'Table'],
    Share: ['Link', 'Email', 'Print'],
  },
  Edit: {
    Transform: ['Rotate', 'Mirror', 'Flip'],
    Insert: ['Shape', 'Chart', 'Line'],
    Arrange: ['Front', 'Back', 'Group'],
  },
  View: {
    Guides: ['Center', 'Grid', 'Ruler'],
    Zoom: ['Fit', 'Wide', 'Actual'],
    Panels: ['Layers', 'Styles', 'History'],
  },
} as const
export const ROOTS = Object.keys(MENU) as (keyof typeof MENU)[]
export const DIALOG = ['Later', 'Skip', 'Cancel'] as const
export type Target = Point & { radius: number }

// A separate random stream per task. Never consume random numbers while painting.
export function stream(seed: number) {
  let x = seed >>> 0
  return () => {
    x = (x + 0x6d2b79f5) >>> 0
    let r = x
    r = Math.imul(r ^ (r >>> 15), r | 1)
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}
export function makeCourse(settings: Settings) {
  const rand = stream(settings.seed ^ (0x9857361 + settings.task.charCodeAt(0) * 2039))
  const choose = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]!
  const shuffle = <T>(list: readonly T[]) => {
    const copy = [...list]
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
    }
    return copy
  }
  const waves = Array.from({ length: 5 }, (_, i) => {
    const angle = rand() * Math.PI * 2
    const speed = 124 + i * 26 + Math.round(rand() * 56)
    return {
      x: 180 + Math.floor(rand() * 600),
      y: 155 + Math.floor(rand() * 260),
      dx: Math.round(Math.cos(angle) * speed),
      dy: Math.round(Math.sin(angle) * speed),
      radius: 36 - i * 2,
    }
  })
  const roots = shuffle(ROOTS)
  const root = choose(roots)
  const branch = MENU[root] as Record<string, readonly string[]>
  const children = shuffle(Object.keys(branch))
  const child = choose(children)
  const leaves = shuffle(branch[child]!)
  const leaf = choose(leaves)
  const path = [root, child, leaf]
  const files = shuffle(FILES)
  const folders = shuffle(FILES)
  const popupAt = (950 + Math.floor(rand() * 750)) * timeScale(settings)
  const dialog = choose(DIALOG)
  const dialogButtons = shuffle([dialog, 'Upgrade', 'Sign in'])
  const teams = shuffle(TEAMS)
  const routes = shuffle(TEAMS)
  const code = (1000 + Math.floor(rand() * 9000)).toString()
  const team = choose(TEAMS)
  const shift = Math.round(rand() * 64) - 32
  return {
    waves,
    roots,
    children,
    leaves,
    path,
    files,
    folders,
    popupAt,
    dialog,
    dialogButtons,
    teams,
    routes,
    code,
    team,
    shift,
  }
}
export type Course = ReturnType<typeof makeCourse>

export function reflect(v: number, min: number, max: number) {
  const span = max - min
  const wrapped = (((v - min) % (span * 2)) + span * 2) % (span * 2)
  return min + Math.min(wrapped, 2 * span - wrapped)
}
export const WAVE_MS = 2200
export const ROUTE_MS = 3000
export function targetAt(course: Course, settings: Settings, t: number): Target {
  const ms = t / timeScale(settings)
  const i = Math.min(4, Math.floor(ms / WAVE_MS))
  const w = course.waves[i]!
  const s = (ms - i * WAVE_MS) / 1000
  return {
    x: Math.round(reflect(w.x + w.dx * s, 88, 872)),
    y: Math.round(reflect(w.y + w.dy * s, 115, 460)),
    radius: w.radius,
  }
}
export function nextTeam(teams: readonly Team[], previous: Team, index: number) {
  const planned = teams[index % teams.length]!
  return planned === previous ? teams[(index + 1) % teams.length]! : planned
}
