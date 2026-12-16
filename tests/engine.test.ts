import test from 'node:test'
import assert from 'node:assert/strict'
import { Trial, center, restore } from '../src/core/engine'
import { type Task, TASKS, TEAMS, WIDTH, HEIGHT, MAX_INPUTS, type Point } from '../src/core/spec'
import { targetAt } from '../src/core/course'

const trial = (task: Task, seed = 42) => new Trial({ task, seed, pace: 'standard' })
const widget = (t: Trial, label: string, role?: string) =>
  center(t.widgets().find((w) => w.label === label && (!role || w.role === role))!)
const click = (t: Trial, point: Point, at = t.now + 1) =>
  t.press(at, { type: 'click', x: point.x, y: point.y })
const choose = (t: Trial, label: string, at?: number) => click(t, widget(t, label), at)

test('all tasks have deterministic courses, strict clocks and half-open deadlines', () => {
  for (const task of TASKS) {
    const t = trial(task, 12)
    assert.deepEqual(t.course, trial(task, 12).course)
    assert.notDeepEqual(t.course, trial(task, 13).course)
    t.tick(1)
    assert.throws(() => t.tick(0), /monotone/)
    assert.throws(() => t.tick(1.2), /integer/)
    assert.equal(click(t, { x: 1, y: 10 }, t.limit), false)
    assert.equal(t.reason, 'time_limit')
    assert.equal(t.now, t.limit)
    assert.equal(t.attempts, 0)
    assert.equal(t.inputs.length, 0)
    assert.equal(t.success, false)
  }
})

test('target trajectories stay on the board and do not depend on the render cadence', () => {
  for (let i = 0; i < 80; i++) {
    const t = trial('tracking', i)
    for (let at = 0; at < t.limit; at += 43) {
      const a = targetAt(t.course, t.settings, at)
      t.tick(at)
      assert.deepEqual(a, t.target)
      assert.ok(
        a.x > a.radius && a.x + a.radius < WIDTH && a.y > a.radius && a.y + a.radius < HEIGHT,
      )
    }
  }
})
test('waves require exactly one hit each and duplicate clicks do not inflate progress', () => {
  const t = trial('tracking')
  for (let i = 0; i < 5; i++) {
    t.tick(i * 2200 + 327)
    click(t, t.target, t.now)
    if (i < 4) click(t, t.target, t.now)
  }
  assert.equal(t.attempts, 9)
  assert.equal(t.correct, 5)
  assert.equal(t.success, true)
  assert.deepEqual(
    t.cues.map((c) => c.response),
    [327, 327, 327, 327, 327],
  )
  const replay = restore(t.settings, t.inputs, t.now)
  assert.deepEqual(replay, t)
  assert.equal(restore(t.settings, t.inputs, 2200).progress, 1)
})
test('missing an entire window leaves an unanswered cue', () => {
  const t = trial('tracking')
  t.tick(2200)
  assert.equal(t.cues.length, 2)
  assert.equal(t.cues[0]?.response, null)
  t.tick(t.limit)
  assert.equal(t.cues.length, 5)
})
test('drag requires press, movement across the board, correct folder and an 80ms hold', () => {
  const t = trial('drag')
  const f = t.course.files[0]!
  const start = widget(t, f, 'file')
  const end = widget(t, f, 'folder')
  click(t, start)
  click(t, end)
  t.press(50, { type: 'down', ...start })
  t.press(129, { type: 'up', ...end })
  t.press(230, { type: 'down', ...start })
  t.press(420, { type: 'up', ...widget(t, t.course.files[1]!, 'folder') })
  assert.equal(t.progress, 0)
  for (const label of t.course.files) {
    t.press(t.now + 100, { type: 'down', ...widget(t, label, 'file') })
    t.press(t.now + 100, { type: 'move', x: 480, y: 320 })
    t.press(t.now + 100, { type: 'up', ...widget(t, label, 'folder') })
  }
  assert.equal(t.success, true)
  assert.equal(t.attempts, 7)
  assert.deepEqual(restore(t.settings, t.inputs, t.now), t)
})
test('menus reset on a wrong branch and reopened choices cannot farm accuracy', () => {
  const t = trial('menu')
  const [a, b, c] = t.course.path as [string, string, string]
  assert.ok(!t.widgets().some((w) => w.label === c))
  choose(t, a)
  choose(
    t,
    t.course.children.find((l) => l !== b)!,
  )
  assert.equal(t.menuLevel, 0)
  choose(t, a)
  choose(t, b)
  choose(t, c)
  assert.equal(t.success, true)
  assert.equal(t.attempts, 4)
  assert.equal(t.correct, 3)
})
test('modal takes precedence over a stale background click at its exact onset', () => {
  const t = trial('popup')
  choose(t, 'Prepare')
  const save = widget(t, 'Save copy')
  click(t, save, t.course.popupAt)
  assert.equal(t.popup, 'open')
  assert.equal(t.progress, 1)
  assert.equal(t.latest.stale, 1)
  choose(t, t.course.dialog, t.now + 155)
  assert.equal(t.latest.response, 155)
  choose(t, 'Save copy')
  assert.equal(t.success, true)
})
test('a slow agent may dismiss the prompt before preparing', () => {
  const t = trial('popup')
  t.tick(t.course.popupAt + 800)
  choose(t, t.course.dialog)
  choose(t, 'Prepare')
  choose(t, 'Save copy')
  assert.equal(t.success, true)
  assert.equal(t.cues[0]?.response, null)
})
test('sequence scores digits consistently across typing batches and permits corrections', () => {
  const t = trial('sequence')
  const code = t.course.code
  choose(t, 'New')
  choose(t, t.course.team)
  t.press(3, { type: 'text', text: code })
  assert.equal(t.field, '')
  choose(t, 'Code')
  t.press(5, { type: 'text', text: '0' })
  t.press(6, { type: 'key', key: 'Enter' })
  assert.ok(!t.done)
  t.press(7, { type: 'key', key: 'Backspace' })
  t.press(8, { type: 'text', text: code })
  choose(t, 'Submit')
  assert.equal(t.success, true)
  assert.equal(t.correct, 8)
  assert.equal(t.attempts, 11)
})
test('redirect counts stale actions, supports manual supersession and replays user input', () => {
  const t = trial('redirect')
  const old = t.route
  choose(t, old, 50)
  const newTeam = TEAMS.find((l) => l !== old)!
  assert.equal(t.press(500, { type: 'steer', team: old }), false)
  t.press(501, { type: 'steer', team: newTeam })
  assert.equal(t.needed, 4)
  choose(t, old, 502)
  assert.equal(t.latest.stale, 1)
  choose(t, newTeam, 700)
  assert.equal(t.latest.response, 199)
  choose(t, newTeam, 3000)
  assert.equal(t.latest.stale, 1)
  assert.notEqual(t.route, newTeam)
  choose(t, t.route)
  t.tick(6000)
  choose(t, t.route)
  assert.ok(t.success)
  assert.deepEqual(restore(t.settings, t.inputs, t.now), t)
})
test('input limit bounds idle movement and the extended protocol scales the course', () => {
  const t = trial('tracking')
  for (let i = 0; i < MAX_INPUTS; i++) t.press(1, { type: 'move', x: 0, y: 0 })
  assert.equal(t.reason, 'input_limit')
  const a = trial('tracking')
  const b = new Trial({ ...a.settings, pace: 'extended' })
  for (let i = 0; i < 11000; i += 17) {
    a.tick(i)
    b.tick(5 * i)
    assert.deepEqual(a.target, b.target)
  }
})
