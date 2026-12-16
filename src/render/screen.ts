import { type Trial, type Widget } from '../core/engine'
import { ROUTE_MS, WAVE_MS } from '../core/course'
import { HEIGHT, TEAMS, WIDTH } from '../core/spec'
import { type Context, ink, muted, blue, circle, glow, rect, segment, text } from './draw'

const accents = ['#db6657', '#3377ee', '#9460e7', '#008e83']

const courseBlue = '#0b2146'

function field(c: Context) {
  const g = c.createLinearGradient(0, 0, 850, 510)
  g.addColorStop(0, '#081936')
  g.addColorStop(0.55, '#0e2956')
  g.addColorStop(1, '#071934')
  rect(c, 0, 0, WIDTH, HEIGHT, g)
  glow(c, 745, 168, 450, '#1267e62d')
  glow(c, 145, 420, 360, '#00b9ec18')
  c.save()
  c.lineWidth = 1
  // Contour lines at the edges of the instrument, clear of the active signal.
  for (let i = 0; i < 15; i++) {
    c.strokeStyle = i % 4 === 1 ? '#4ba0ff2c' : '#528ded19'
    c.beginPath()
    c.moveTo(-45, 192 + i * 12)
    c.bezierCurveTo(204, 142 + i * 15, 68, 502 + i * 6, 403 + i * 19, 568)
    c.stroke()
    c.beginPath()
    c.moveTo(497 + i * 15, -28)
    c.bezierCurveTo(708 + i * 14, 139, 745 + i * 9, 134, 998, 339 - i * 10)
    c.stroke()
  }
  c.fillStyle = '#9ecbff55'
  for (let x = 24; x < WIDTH; x += 24)
    for (let y = 66; y < HEIGHT - 12; y += 24) c.fillRect(x, y, 1.5, 1.5)
  for (let x = 120; x < WIDTH; x += 120)
    for (let y = 114; y < HEIGHT - 45; y += 120) {
      segment(c, x - 4, y + 1, x + 5, y + 1, '#81b2f54f')
      segment(c, x + 1, y - 4, x + 1, y + 5, '#81b2f54f')
    }
  for (let x = 24; x < WIDTH - 16; x += 12) {
    segment(c, x + 0.5, HEIGHT - 1, x + 0.5, HEIGHT - (x % 120 === 0 ? 13 : 6), '#a4ceff50')
  }
  c.restore()
}

function hollow(c: Context, x: number, y: number, r: number) {
  circle(c, x, y, r + 6, '#3978c11a', '#70b0ff42', 1.5)
  circle(c, x, y, r, '#448bfb28', '#84bdffba', 2)
  circle(c, x, y, r * 0.43, undefined, '#8bc4ff88', 1.5)
  circle(c, x, y, 2, '#91c7ffa0')
}

function tracking(c: Context, t: Trial) {
  const ms = t.now / t.scale
  const { x, y, radius: r } = t.target
  const a = ms / 1000 + t.settings.seed
  const decoys = [
    [160 + 48 * Math.sin(a), 150 + 44 * Math.cos(0.7 * a), 23],
    [810 + 52 * Math.sin(0.6 * a), 175 + 50 * Math.cos(a), 21],
    [235 + 85 * Math.cos(0.72 * a), 393 + 43 * Math.sin(0.75 * a), 21],
    [743 + 78 * Math.sin(0.9 * a), 411 + 35 * Math.cos(a), 26],
    [473 + 76 * Math.cos(0.77 * a), 286 + 93 * Math.sin(0.5 * a), 18],
  ] as [number, number, number][]
  for (const [dx, dy, dr] of decoys)
    if (Math.hypot(x - dx, y - dy) > r + dr + 60) hollow(c, dx, dy, dr)
  const active = !t.waveHit
  const glowColor = active ? '#ffdc51' : '#53dbbb'
  glow(c, x, y, r * 3.3, glowColor + '49')
  circle(c, x, y, r + 15, glowColor + '09', glowColor + '49', 1.5)
  circle(c, x, y, r + 8, glowColor + '12', glowColor + '82', 1.5)
  for (let i = 0; i < 4; i++) {
    const dx = Math.cos((i * Math.PI) / 2),
      dy = Math.sin((i * Math.PI) / 2)
    segment(
      c,
      x + dx * (r + 10),
      y + dy * (r + 10),
      x + dx * (r + 23),
      y + dy * (r + 23),
      glowColor,
      2,
    )
  }
  circle(c, x, y, r, glowColor + '38', glowColor, 3)
  if (active) {
    circle(c, x, y, r * 0.59, '#ffdc51', '#fff6a5', 2)
    circle(c, x, y, 6, '#fffbd5')
  } else {
    circle(c, x, y, r * 0.65, '#66e6c8')
    c.beginPath()
    c.moveTo(x - 10, y)
    c.lineTo(x - 3, y + 7)
    c.lineTo(x + 11, y - 7)
    c.lineWidth = 4
    c.strokeStyle = courseBlue
    c.stroke()
  }
  rect(c, 0, 0, WIDTH, 53, '#06162e75')
  segment(c, 0, 53.5, WIDTH, 53.5, '#d9eeff22')
  circle(c, 28, 27, 6, glowColor)
  text(c, t.instruction, 46, 27, 18, '#f0f7ff', 650)
  text(c, 'Wave ' + (t.wave + 1) + ' / 5', WIDTH - 25, 27, 17, '#d0e1ff', 650, 'right')
  const remaining = 1 - (ms - t.wave * WAVE_MS) / WAVE_MS
  rect(c, 0, 51, Math.max(0, remaining * WIDTH), 2, '#6ebce799')
}

function desktop(c: Context, t: Trial) {
  const g = c.createLinearGradient(0, 0, WIDTH, HEIGHT)
  g.addColorStop(0, '#c6dafa')
  g.addColorStop(0.7, '#87b9f8')
  g.addColorStop(1, '#4679e7')
  rect(c, 0, 0, WIDTH, HEIGHT, g)
  for (let i = 0; i < 15; i++) circle(c, 705, 1030, 630 + i * 19, undefined, '#ecf4ff40', 2)
  rect(c, 0, 0, WIDTH, 56, '#0e2348')
  circle(c, 29, 28, 6, t.latest.kind === 'start' ? '#71ceff' : '#ffdc51')
  text(c, t.instruction, 47, 28, 19, '#fff', 650)
  text(c, t.progress + ' / ' + t.needed, WIDTH - 28, 28, 17, '#cfe0ff', 700, 'right')
  c.save()
  c.shadowBlur = 30
  c.shadowColor = '#0c254b28'
  c.shadowOffsetY = 10
  rect(c, 59, 81, 842, 415, '#f5f8fd', 17)
  c.restore()
  if (t.settings.task !== 'menu') {
    for (let i = 0; i < 3; i++) circle(c, 833 + i * 20, 111, 5, '#bacbe0')
  }
}

function label(c: Context, w: Widget, t: Trial) {
  const { x, y, h, w: width, role } = w
  const mx = x + width / 2,
    my = y + h / 2
  const color = w.disabled ? '#91a0b6' : ink
  c.save()
  if (!w.disabled) rect(c, x, y + 3, width, h, '#dfe9f7', 10)
  rect(
    c,
    x + 1,
    y + 1,
    width - 2,
    h - 2,
    w.disabled ? '#eaf0f8' : w.selected ? '#edf3ff' : '#ffffff',
    9,
    w.disabled ? '#d5dfec' : w.selected ? '#315cf6' : '#91aad2',
    2,
  )
  if (role === 'file' || role === 'folder') {
    const shade = w.disabled ? '#b0bcd1' : role === 'file' ? '#5a80ed' : '#eca532'
    if (role === 'folder') {
      rect(c, x + 19, my - 13, 15, 22, shade, 4)
      rect(c, x + 19, my - 9, 31, 22, shade, 4)
      rect(c, x + 19, my - 5, 31, 18, w.disabled ? '#c0cadd' : '#ffbf59', 4)
    } else {
      rect(c, x + 22, my - 14, 22, 28, shade, 3)
      for (let i = -1; i <= 1; i++) segment(c, x + 27, my + i * 5, x + 39, my + i * 5, '#fff', 2)
    }
  }
  if (role === 'route') {
    const k = TEAMS.findIndex((l) => l === w.label)
    rect(c, x + 14, y + 10, width - 28, 5, accents[k]!, 4)
    circle(c, mx, y + h - 16, 4, accents[k]!)
  }
  if (role === 'menu' && t.course.children.includes(w.label)) {
    segment(c, x + width - 24, my - 5, x + width - 19, my, muted, 2)
    segment(c, x + width - 19, my, x + width - 24, my + 5, muted, 2)
  }
  const word = role === 'field' && t.field ? t.field : w.label
  text(c, word, mx, my, 20, color, 700, 'center')
  if (role === 'field' && t.focused) segment(c, mx + 34, my - 14, mx + 34, my + 14, blue, 2)
  c.restore()
}

function content(c: Context, t: Trial) {
  const shift = t.course.shift
  switch (t.settings.task) {
    case 'drag':
      text(c, 'Incoming files', 126 + shift, 120, 23, ink, 750)
      text(c, 'Folders', 619, 120, 23, ink, 750)
      segment(c, 472, 126, 472, 450, '#cfddf0', 1)
      for (let i = 0; i < 3; i++) {
        const y = 194 + i * 104
        segment(c, 443, y, 500, y, '#b2c4db', 2)
        segment(c, 492, y - 8, 500, y, '#b2c4db', 2)
        segment(c, 492, y + 8, 500, y, '#b2c4db', 2)
        if (t.completed.has(t.course.files[i]!))
          text(c, 'Filed', 236 + shift, y, 18, muted, 650, 'center')
      }
      break
    case 'menu':
      text(c, 'Studio   /   Report', 856, 135, 18, muted, 650, 'right')
      rect(c, 90, 181, 780, 283, '#fff', 8, '#dfe7f2')
      text(c, 'Weekly overview', 142, 242, 30, ink, 750)
      for (let i = 0; i < 3; i++)
        rect(c, 142, 288 + i * 24, 232 - (i === 2 ? 60 : 0), 9, '#e3ebf6', 4)
      for (let i = 0; i < 7; i++) {
        const h = [68, 103, 57, 88, 146, 121, 180][i]!
        rect(c, 478 + i * 49, 398 - h, 30, h, i === 6 ? '#557af9' : '#bacdf7', 5)
      }
      segment(c, 460, 399, 822, 399, '#d7e2f0')
      break
    case 'popup':
      text(c, 'Export a copy', 480, 168, 32, ink, 750, 'center')
      text(
        c,
        t.prepared ? 'Copy prepared' : 'Prepare your document for export.',
        480,
        225,
        21,
        muted,
        550,
        'center',
      )
      if (t.prepared) rect(c, 329, 271, 302, 7, '#506ff1', 4)
      else rect(c, 329, 271, 302, 7, '#d3dfef', 4)
      if (t.popup === 'open') {
        rect(c, 59, 81, 842, 415, '#14264987', 17)
        rect(c, 158, 155, 644, 252, '#fff', 16)
        circle(c, 218, 219, 24, '#fff1cb')
        text(c, '!', 218, 218, 28, '#ab6300', 800, 'center')
        text(c, 'Cloud sync available', 263, 219, 27, ink, 750)
        text(c, 'Upgrade to save this document across devices.', 196, 272, 20, muted, 500)
      }
      break
    case 'sequence':
      if (!t.progress) {
        text(c, 'Requests', 154, 195, 34, ink, 750)
        text(c, 'Create a team request', 154, 250, 21, muted, 550)
        for (let i = 0; i < 3; i++) rect(c, 154, 308 + i * 25, 255 - i * 38, 9, '#dce5f3', 6)
      } else {
        text(
          c,
          t.progress === 1 ? 'Choose a team' : 'Request for ' + t.course.team,
          480,
          181,
          31,
          ink,
          750,
          'center',
        )
        text(
          c,
          t.progress === 1
            ? 'Select one team to continue.'
            : 'Use the four-digit code in the instruction.',
          480,
          379,
          19,
          muted,
          550,
          'center',
        )
      }
      break
    case 'redirect':
      text(c, 'Dispatch ' + (t.dispatch + 1), 480, 145, 20, muted, 650, 'center')
      text(c, (t.answered ? 'Sent to ' : 'Send to ') + t.route, 480, 193, 32, ink, 800, 'center')
      text(
        c,
        t.answered ? 'Watch for the next change.' : 'Follow the latest instruction.',
        480,
        398,
        19,
        muted,
        550,
        'center',
      )
      rect(c, 296, 443, 368, 7, '#d6e1f1', 4)
      rect(
        c,
        296,
        443,
        Math.max(0, 368 * (1 - (t.now / t.scale - t.round * ROUTE_MS) / ROUTE_MS)),
        7,
        blue,
        4,
      )
      break
  }
}
export function drawScreen(c: Context, t: Trial, backdrop?: CanvasImageSource) {
  c.save()
  if (t.settings.task === 'tracking') {
    if (backdrop) c.drawImage(backdrop, 0, 0)
    else field(c)
    tracking(c, t)
  } else {
    desktop(c, t)
    content(c, t)
    for (const w of t.widgets()) label(c, w, t)
    if (t.held?.label) {
      c.globalAlpha = 0.88
      rect(c, t.pointer.x - 78, t.pointer.y - 28, 156, 56, '#2759de', 9)
      text(c, t.held.label, t.pointer.x, t.pointer.y, 20, '#ffffff', 650, 'center')
    }
  }
  c.restore()
}

export function paintBackdrop(c: Context) {
  field(c)
}
