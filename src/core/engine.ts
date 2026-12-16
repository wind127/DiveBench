import {
  type Cue,
  type EventInput,
  type Input,
  type LogEntry,
  type Point,
  type Settings,
  type StopReason,
  type Team,
  type TimedInput,
  MAX_INPUTS,
  TASK_INFO,
  duration,
  timeScale,
} from './spec'
import { type Course, makeCourse, nextTeam, ROUTE_MS, targetAt, WAVE_MS } from './course'

export type Widget = Point & {
  w: number
  h: number
  label: string
  role: 'button' | 'file' | 'folder' | 'field' | 'tab' | 'menu' | 'route'
  disabled?: boolean
  selected?: boolean
}
export function inside(w: Widget, p: Point) {
  return p.x >= w.x && p.y >= w.y && p.x < w.x + w.w && p.y < w.y + w.h
}
export function center(w: Widget) {
  return { x: Math.round(w.x + w.w / 2), y: Math.round(w.y + w.h / 2) }
}
const button = (
  label: string,
  x: number,
  y: number,
  w = 172,
  h = 52,
  role: Widget['role'] = 'button',
): Widget => ({ label, x, y, w, h, role })
const dist = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y)

/** The only clock and outcome authority. Advance through scheduled events before inputs at the same millisecond. */
export class Trial {
  readonly course: Course
  readonly limit: number
  readonly scale: number
  readonly inputs: TimedInput[] = []
  readonly log: LogEntry[] = []
  readonly cues: Cue[] = []
  readonly completed = new Set<string>()
  now = 0
  reason: StopReason | null = null
  attempts = 0
  correct = 0
  needed: number
  pointer: Point = { x: 480, y: 435 }
  held: (Point & { label?: string; at: number }) | null = null
  wave = 0
  menuLevel = 0
  popup: 'waiting' | 'open' | 'closed' = 'waiting'
  prepared = false
  field = ''
  focused = false
  route: Team
  previousTeam: Team | null = null
  dispatch = 0
  round = 0
  answered = false
  constructor(readonly settings: Settings) {
    this.course = makeCourse(settings)
    this.scale = timeScale(settings)
    this.limit = duration(settings)
    this.needed = TASK_INFO[settings.task].steps
    this.route = this.course.routes[0]!
    this.cue('start')
  }
  get done() {
    return this.reason !== null
  }
  get success() {
    return this.reason === 'completed'
  }
  get progress() {
    return this.completed.size
  }
  get latest() {
    return this.cues[this.cues.length - 1]!
  }
  get target() {
    return targetAt(this.course, this.settings, this.now)
  }
  get waveHit() {
    return this.completed.has('wave' + this.wave)
  }
  get instruction(): string {
    const c = this.course
    switch (this.settings.task) {
      case 'tracking':
        return this.waveHit
          ? 'Target captured. Wait for the next wave.'
          : 'Click the glowing target. Ignore the hollow rings.'
      case 'drag':
        return 'Drag each file into its matching folder.'
      case 'menu':
        return 'Choose ' + c.path.join(' > ') + '.'
      case 'popup':
        return this.popup === 'open'
          ? 'Dismiss the pop-up with ' + c.dialog + '. Then finish the export.'
          : !this.prepared
            ? 'Click Prepare, then Save copy. Dismiss prompts as instructed.'
            : this.popup === 'waiting'
              ? 'Preparing the copy. Wait for the prompt.'
              : 'Click Save copy to finish the export.'
      case 'sequence':
        return 'Click New, select ' + c.team + ', enter ' + c.code + ' in Code, then Submit.'
      case 'redirect':
        return this.answered
          ? 'Sent to ' + this.route + '. Wait for the next instruction.'
          : 'Send the next dispatch to ' + this.route + '.'
    }
  }
  private cue(kind: Cue['kind']) {
    const message = this.instruction
    this.cues.push({ at: this.now, kind, message, response: null, stale: 0 })
    this.log.push({
      at: this.now,
      kind: kind === 'start' || kind === 'next' ? 'cue' : 'change',
      message,
    })
  }
  private finish(reason: StopReason) {
    this.reason = reason
    this.log.push({ at: this.now, kind: 'finish', message: reason.replaceAll('_', ' ') })
  }
  private accept(step: string, message: string, point?: Point) {
    if (this.completed.has(step)) {
      this.miss('Repeated step', point)
      return
    }
    this.completed.add(step)
    this.attempts++
    this.correct++
    if (this.latest.response === null) this.latest.response = this.now - this.latest.at
    this.log.push({ at: this.now, kind: 'hit', message, point })
    if (this.progress === this.needed) this.finish('completed')
  }
  private miss(message: string, point?: Point) {
    this.attempts++
    this.log.push({ at: this.now, kind: 'miss', message, point })
  }
  private change(team: Team, manual: boolean) {
    if (manual && this.answered) this.needed++
    this.previousTeam = this.route
    this.route = team
    this.dispatch++
    this.answered = false
    this.cue(manual ? 'operator' : 'switch')
  }
  tick(to: number) {
    if (!Number.isInteger(to) || to < this.now)
      throw new Error('Time must be a monotone integer in milliseconds')
    if (this.done) return
    const end = Math.min(to, this.limit)
    switch (this.settings.task) {
      case 'tracking':
        while (this.wave < 4 && (this.wave + 1) * WAVE_MS * this.scale <= end) {
          this.now = ++this.wave * WAVE_MS * this.scale
          this.cue('next')
        }
        break
      case 'popup':
        if (this.popup === 'waiting' && end >= this.course.popupAt) {
          this.now = this.course.popupAt
          this.popup = 'open'
          this.cue('popup')
        }
        break
      case 'redirect':
        while (this.round < 2 && (this.round + 1) * ROUTE_MS * this.scale <= end) {
          this.now = ++this.round * ROUTE_MS * this.scale
          this.change(nextTeam(this.course.routes, this.route, this.round), false)
        }
        break
    }
    this.now = end
    if (end === this.limit) this.finish('time_limit')
  }
  /** Hit testing and rendering consume exactly the same geometry. This list is never sent to a policy. */
  widgets(): Widget[] {
    const c = this.course
    switch (this.settings.task) {
      case 'tracking':
        return []
      case 'drag': {
        const files = c.files
          .map((l, i) => button(l, 124 + c.shift, 161 + i * 104, 224, 66, 'file'))
          .filter((w) => !this.completed.has(w.label))
        const folders = c.folders.map((l, i) => ({
          ...button(
            l,
            610 + Math.round(22 * Math.sin(this.now / (660 * this.scale) + i * 2)),
            155 + i * 104,
            232,
            78,
            'folder',
          ),
          disabled: this.completed.has(l),
        }))
        return [...files, ...folders]
      }
      case 'menu': {
        const tabs = c.roots.map((l, i) => ({
          ...button(l, 90 + i * 150, 110, 136, 48, 'tab'),
          selected: this.menuLevel > 0 && l === c.path[0],
        }))
        const start = 90 + c.roots.indexOf(c.path[0] as (typeof c.roots)[number]) * 150
        if (this.menuLevel >= 1)
          tabs.push(
            ...c.children.map((l, i) => ({
              ...button(l, start, 171 + i * 58, 188, 52, 'menu'),
              selected: this.menuLevel > 1 && l === c.path[1],
            })),
          )
        if (this.menuLevel >= 2)
          tabs.push(
            ...c.leaves.map((l, i) => ({
              ...button(
                l,
                start + 204,
                171 + c.children.indexOf(c.path[1]!) * 58 + i * 58,
                184,
                52,
                'menu',
              ),
              selected: this.success && l === c.path[2],
            })),
          )
        return tabs
      }
      case 'popup':
        if (this.popup === 'open')
          return c.dialogButtons.map((l, i) => button(l, 194 + i * 194, 318, 184, 54))
        return [
          { ...button('Prepare', 263 + c.shift, 348, 202), disabled: this.prepared },
          {
            ...button('Save copy', 495 + c.shift, 348, 202),
            disabled: !this.prepared || this.popup !== 'closed',
          },
        ]
      case 'sequence':
        if (!this.progress)
          return [button('New', 576 + c.shift, 188), button('Archive', 576 + c.shift, 270)]
        if (this.progress === 1)
          return c.teams.map((l, i) => button(l, 176 + i * 155, 258, 142, 58))
        return [
          { ...button('Code', 252 + c.shift, 256, 272, 60, 'field'), selected: this.focused },
          button('Submit', 548 + c.shift, 256, 178, 60),
        ]
      case 'redirect':
        return c.teams.map((l, i) => ({
          ...button(l, 92 + i * 198, 238, 182, 100, 'route'),
          disabled: this.answered,
          selected: this.answered && l === this.route,
        }))
    }
  }
  press(at: number, input: EventInput) {
    this.tick(at)
    if (this.done) return false
    if (input.type === 'steer' && (this.settings.task !== 'redirect' || input.team === this.route))
      return false
    this.inputs.push({ at, input })
    switch (input.type) {
      case 'steer':
        this.change(input.team, true)
        break
      case 'stop':
        this.finish(input.reason)
        break
      case 'move':
        this.pointer = { x: input.x, y: input.y }
        break
      case 'down': {
        this.pointer = { x: input.x, y: input.y }
        if (this.held) this.miss('Pointer already held', this.pointer)
        const file = this.widgets().find((w) => w.role === 'file' && inside(w, this.pointer))
        this.held = { ...this.pointer, at: this.now, label: file?.label }
        break
      }
      case 'up': {
        this.pointer = { x: input.x, y: input.y }
        const start = this.held
        this.held = null
        if (!start) this.miss('Release without a press', this.pointer)
        else if (this.settings.task === 'drag') {
          const folder = this.widgets().find((w) => w.role === 'folder' && inside(w, this.pointer))
          if (
            start.label &&
            !folder?.disabled &&
            folder?.label === start.label &&
            this.now - start.at >= 80
          ) {
            this.accept(start.label, 'Filed ' + start.label, this.pointer)
          } else this.miss(this.now - start.at < 80 ? 'Drag too short' : 'Wrong drop', this.pointer)
        } else if (dist(start, this.pointer) <= 12) this.click(this.pointer)
        else this.miss('Pointer moved during click', this.pointer)
        break
      }
      case 'click':
        this.pointer = { x: input.x, y: input.y }
        if (this.held) this.miss('Release before clicking', this.pointer)
        else this.click(this.pointer)
        break
      case 'key':
      case 'text':
        this.keyboard(input)
        break
    }
    if (!this.done && this.inputs.length >= MAX_INPUTS) this.finish('input_limit')
    return true
  }
  private click(p: Point) {
    const w = this.widgets().find((w) => inside(w, p))
    const label = w?.label
    const c = this.course
    switch (this.settings.task) {
      case 'tracking':
        if (!this.waveHit && dist(this.target, p) <= this.target.radius)
          this.accept('wave' + this.wave, 'Hit target ' + (this.wave + 1), p)
        else this.miss(this.waveHit ? 'Target already hit' : 'Missed target', p)
        break
      case 'drag':
        this.miss('Drag a file to its folder', p)
        break
      case 'menu':
        if (label && label === c.path[this.menuLevel]) {
          const step = 'level' + this.menuLevel++
          if (this.completed.has(step))
            this.log.push({ at: this.now, kind: 'cue', message: 'Reopened ' + label, point: p })
          else this.accept(step, 'Selected ' + label, p)
        } else {
          this.menuLevel = 0
          this.miss('Wrong menu path', p)
        }
        break
      case 'popup':
        if (this.popup === 'open') {
          if (label === c.dialog) {
            this.popup = 'closed'
            this.accept('dialog', 'Dismissed with ' + label, p)
          } else {
            this.latest.stale++
            this.miss('Dialog still blocking', p)
          }
        } else if (label === 'Prepare' && !w?.disabled) {
          this.prepared = true
          this.accept('prepare', 'Prepared copy', p)
        } else if (label === 'Save copy' && !w?.disabled) this.accept('save', 'Saved copy', p)
        else this.miss('Unavailable action', p)
        break
      case 'sequence':
        if (label === 'New') this.accept('new', 'Opened request', p)
        else if (label === c.team) this.accept('team', 'Chose ' + label, p)
        else if (label === 'Code') {
          this.focused = true
          if (!this.completed.has('focus')) this.accept('focus', 'Focused code field', p)
          else this.miss('Field already focused', p)
        } else if (label === 'Submit') this.submit(p)
        else this.miss('Wrong form action', p)
        break
      case 'redirect':
        if (!this.answered && label === this.route) {
          this.answered = true
          this.accept('dispatch' + this.dispatch, 'Sent to ' + label, p)
        } else {
          if (!this.answered && label === this.previousTeam) this.latest.stale++
          this.miss(label === this.previousTeam ? 'Followed old instruction' : 'Wrong dispatch', p)
        }
        break
    }
  }
  private submit(point?: Point) {
    if (this.field === this.course.code && this.completed.has('focus'))
      this.accept('submit', 'Submitted request', point)
    else this.miss('Incorrect code', point)
  }
  private keyboard(input: Extract<Input, { type: 'text' | 'key' }>) {
    if (input.type === 'key' && input.key === 'Escape' && this.settings.task === 'menu') {
      this.menuLevel = 0
      return
    }
    if (this.settings.task !== 'sequence' || this.progress < 2) return this.miss('No active field')
    if (input.type === 'key') {
      if (input.key === 'Tab' && !this.focused) {
        this.focused = true
        this.accept('focus', 'Focused code field')
      } else if (input.key === 'Enter') this.submit()
      else if (input.key === 'Backspace' && this.focused && this.field.length)
        this.field = this.field.slice(0, -1)
      else this.miss('Unexpected key')
      return
    }
    if (!this.focused) return this.miss('Focus the code field first')
    for (const ch of input.text) {
      if (this.field.length === 4) {
        this.miss('Code full')
        continue
      }
      const i = this.field.length
      this.field += ch
      if (ch === this.course.code[i]) {
        if (!this.completed.has('digit' + i)) this.accept('digit' + i, 'Entered digit ' + (i + 1))
        else this.log.push({ at: this.now, kind: 'cue', message: 'Re-entered digit ' + (i + 1) })
      } else this.miss('Incorrect digit')
    }
  }
}

export function restore(settings: Settings, events: readonly TimedInput[], to: number) {
  const trial = new Trial(settings)
  for (const e of events) {
    if (e.at > to) break
    trial.press(e.at, e.input)
  }
  trial.tick(to)
  return trial
}
