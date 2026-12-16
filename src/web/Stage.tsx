import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  StepBack,
  StepForward,
  Timer,
  Waypoints,
} from 'lucide-react'
import { type Trial } from '../core/engine'
import {
  type AgentInfo,
  type Call,
  type Input,
  HEIGHT,
  type Point,
  type Team,
  TEAMS,
  WIDTH,
} from '../core/spec'
import { drawScreen, paintBackdrop } from '../render/screen'
import { browserSurface } from './agents'
import { seconds, useText } from './ui'
import { preview, overlay } from './overlay'

export type Lane = { t: Trial; agent: AgentInfo; calls: Call[] }
export type StageMode = 'setup' | 'running' | 'finished' | 'replay'
export type Playback = {
  playing: boolean
  speed: number
  seek: (ms: number) => void
  toggle: () => void
  setSpeed: (speed: number) => void
  step: (dir: -1 | 1) => void
}
function mapPoint(e: PointerEvent<HTMLCanvasElement>): Point {
  const bounds = e.currentTarget.getBoundingClientRect()
  return {
    x: Math.max(
      0,
      Math.min(WIDTH - 1, Math.floor(((e.clientX - bounds.left) * WIDTH) / bounds.width)),
    ),
    y: Math.max(
      0,
      Math.min(HEIGHT - 1, Math.floor(((e.clientY - bounds.top) * HEIGHT) / bounds.height)),
    ),
  }
}
function visibleTrial(lanes: Lane[], indices: number[]) {
  const first = lanes[indices[0]!]!.t
  if (first.settings.task !== 'tracking') return first
  return indices.map((i) => lanes[i]!.t).find((t) => !t.waveHit && !t.done) ?? first
}
type ViewProps = {
  lanes: Lane[]
  indices: number[]
  mode: StageMode
  trail: boolean
  input?: (input: Input) => void
}
export function View({ lanes, indices, mode, trail, input }: ViewProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const first = lanes[indices[0]!]!
  const display = visibleTrial(lanes, indices)
  const tracking = display.settings.task === 'tracking'
  const background = useMemo(() => {
    if (!tracking) return
    const c = browserSurface(WIDTH, HEIGHT).context
    paintBackdrop(c)
    return c.canvas
  }, [tracking])
  const manual = first.agent.kind === 'human' || first.agent.kind === 'desktop'
  const active = mode === 'running' && manual && !!input
  const held = useRef<number | null>(null)
  const lastMove = useRef(0)
  useLayoutEffect(() => {
    const c = ref.current!.getContext('2d')!
    drawScreen(c, display, background)
    if (mode === 'setup' && tracking && !manual)
      for (const i of indices) preview(c, i, lanes[i]!.agent.name, trail)
    if (mode !== 'setup' && !active) {
      overlay(c, lanes, indices, display, trail)
    }
  })
  useEffect(() => {
    if (active) {
      ref.current?.focus({ preventScroll: true })
      ref.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    } else held.current = null
  }, [active])
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!active || held.current !== null || e.button !== 0) return
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    held.current = e.pointerId
    input({ type: 'down', ...mapPoint(e) })
  }
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!active || !e.isPrimary || performance.now() - lastMove.current < 16) return
    lastMove.current = performance.now()
    input({ type: 'move', ...mapPoint(e) })
  }
  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!active || held.current !== e.pointerId) return
    held.current = null
    input({ type: 'up', ...(e.type === 'pointercancel' ? { x: 0, y: 0 } : mapPoint(e)) })
  }
  const key = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (!active || e.ctrlKey || e.metaKey || e.altKey) return
    if (/^\d$/.test(e.key)) input({ type: 'text', text: e.key })
    else if (
      e.key === 'Backspace' ||
      e.key === 'Enter' ||
      (e.key === 'Escape' && first.t.settings.task === 'menu')
    )
      input({ type: 'key', key: e.key })
    else if (
      e.key === 'Tab' &&
      !e.shiftKey &&
      first.t.settings.task === 'sequence' &&
      first.t.progress === 2
    )
      input({ type: 'key', key: e.key })
    else return
    e.preventDefault()
  }
  return (
    <canvas
      ref={ref}
      width={WIDTH}
      height={HEIGHT}
      className={'screen' + (active ? ' interactive' : '')}
      role={active ? 'application' : 'img'}
      aria-label={display.instruction}
      tabIndex={active ? 0 : undefined}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    />
  )
}

type StageProps = {
  lanes: Lane[]
  mode: StageMode
  time: number
  end: number
  playback?: Playback
  input?: (e: Input) => void
  steer?: (team: Team) => void
}
export function Stage({ lanes, mode, time, end, playback, input, steer }: StageProps) {
  const t = useText()
  const first = lanes[0]!.t
  const parent = useRef<HTMLElement>(null)
  const [full, setFull] = useState(false)
  const [trail, setTrail] = useState(true)
  const [lane, setLane] = useState(-1)
  const [wide, setWide] = useState(false)
  const track = first.settings.task === 'tracking'
  const dual = lanes.length === 2 && mode !== 'setup'
  const showAll = !dual || lane === -1 || !lanes[lane]
  const split = dual && showAll && !track
  const indices = showAll ? lanes.map((_, i) => i) : [lane]
  const showInstructions = split && lanes.some((l) => l.t.instruction !== first.instruction)
  useEffect(() => {
    setLane(-1)
  }, [first.settings.task, mode === 'setup'])
  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === parent.current)
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setWide(false)
    }
    document.addEventListener('fullscreenchange', change)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      document.removeEventListener('keydown', key)
    }
  }, [])
  const expand = async () => {
    if (full) {
      await document.exitFullscreen()
      return
    }
    if (wide) {
      setWide(false)
      return
    }
    try {
      await parent.current!.requestFullscreen()
    } catch {
      setWide(true)
    }
  }
  const status =
    mode === 'setup'
      ? t('Ready', '就绪')
      : mode === 'running'
        ? t('Live', '实时')
        : mode === 'finished'
          ? t('Finished', '已结束')
          : t('Replay', '回放')
  const markerTimes =
    first.settings.task === 'tracking'
      ? [1, 2, 3, 4].map((i) => 2200 * i * first.scale)
      : first.settings.task === 'redirect'
        ? [3000 * first.scale, 6000 * first.scale]
        : first.settings.task === 'popup' && (playback || first.popup !== 'waiting')
          ? [first.course.popupAt]
          : []
  return (
    <section
      ref={parent}
      className={'stage panel ' + (wide ? 'expanded' : '')}
      aria-label={t('Arena screen', '竞技场画面')}
    >
      <div className="screen-wrap">
        {split ? (
          <div className="split">
            {lanes.map((l, i) => (
              <div key={i}>
                <strong className={'lane' + i}>{l.agent.name}</strong>
                <View lanes={lanes} indices={[i]} mode={mode} trail={trail} />
                <span>
                  {l.t.progress} / {l.t.needed}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <View lanes={lanes} indices={indices} mode={mode} trail={trail} input={input} />
        )}
      </div>
      <div className="mobile-instruction">
        {showInstructions
          ? lanes.map((l, i) => (
              <div key={i}>
                <b>{l.agent.name}</b> · {l.t.instruction}
              </div>
            ))
          : visibleTrial(lanes, indices).instruction}
      </div>
      <div className="stage-tools">
        <div className="scrub">
          <div className="track">
            <div style={{ width: Math.min(100, (100 * time) / Math.max(1, end)) + '%' }} />
            {markerTimes
              .filter((ms) => ms < end)
              .map((ms) => (
                <i key={ms} style={{ left: (100 * ms) / end + '%' }} />
              ))}
          </div>
          {playback && (
            <input
              type="range"
              min={0}
              max={end || 1}
              step={1}
              value={time}
              aria-label={t('Replay position', '回放进度')}
              onChange={(e) => playback.seek(+e.target.value)}
            />
          )}
        </div>
        <div className="tool-row">
          {playback ? (
            <div className="transport">
              <button
                className="icon"
                onClick={() => playback.step(-1)}
                aria-label={t('Previous event', '上一事件')}
              >
                <StepBack />
              </button>
              <button
                className="icon play-replay"
                onClick={playback.toggle}
                aria-label={
                  playback.playing ? t('Pause replay', '暂停回放') : t('Play replay', '播放回放')
                }
              >
                {playback.playing ? (
                  <Pause />
                ) : time >= end ? (
                  <RotateCcw />
                ) : (
                  <Play fill="currentColor" />
                )}
              </button>
              <button
                className="icon"
                onClick={() => playback.step(1)}
                aria-label={t('Next event', '下一事件')}
              >
                <StepForward />
              </button>
            </div>
          ) : (
            <span className={'stage-state state-' + mode}>
              <i />
              {status}
            </span>
          )}
          <span className="clock">
            <Timer size={16} />
            <b>{seconds(time).slice(0, -2)}</b> / {seconds(end)}
          </span>
          <div className="spacer" />
          {dual && (
            <select
              className="small-select view-choice"
              value={lane}
              onChange={(e) => setLane(+e.target.value)}
              aria-label={t('Viewpoint', '查看视角')}
            >
              <option value={-1}>
                {track ? t('Both paths', '双轨迹') : t('Split view', '分屏')}
              </option>
              {lanes.map((l, i) => (
                <option value={i} key={i}>
                  {l.agent.name}
                </option>
              ))}
            </select>
          )}
          {playback && (
            <select
              className="small-select speed-choice"
              value={playback.speed}
              onChange={(e) => playback.setSpeed(+e.target.value)}
              aria-label={t('Playback speed', '回放速度')}
            >
              {[0.25, 0.5, 1, 1.5, 2, 4].map((rate) => (
                <option key={rate} value={rate}>
                  {rate}×
                </option>
              ))}
            </select>
          )}
          <button
            className="icon trail"
            aria-pressed={trail}
            title={t('Cursor trails', '显示操作轨迹')}
            aria-label={t('Cursor trails', '显示操作轨迹')}
            onClick={() => setTrail(!trail)}
          >
            <Waypoints />
          </button>
          <button
            className="icon"
            aria-label={t('Toggle fullscreen', '切换全屏')}
            title={t('Toggle fullscreen', '切换全屏')}
            onClick={expand}
          >
            {full || wide ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      </div>
      {steer && first.settings.task === 'redirect' && (
        <div className="steer">
          <span>
            <SlidersHorizontal size={16} />
            {t('Change destination', '更改目的地')}
          </span>
          <div>
            {TEAMS.map((team) => (
              <button
                key={team}
                disabled={lanes.every((l) => l.t.done || l.t.route === team)}
                onClick={() => steer(team)}
              >
                {team}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
