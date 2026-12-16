import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Scan, ChevronDown, ArrowRight, Zap } from 'lucide-react'
import { type Episode } from '../core/record'
import {
  clickGeometry,
  decisions,
  inspectFrames,
  repeatedMisses,
  type DecisionRow,
} from '../core/decisions'
import { type Trial } from '../core/engine'
import { HEIGHT, WIDTH } from '../core/spec'
import { circle, path, segment } from '../render/draw'
import { drawScreen } from '../render/screen'
import { MASK, MASK_ID } from '../agents/mask'
import { fmtMs, seconds, useText } from './ui'

function Picture({
  trial,
  row,
  masked = false,
}: {
  trial: Trial
  row: DecisionRow
  masked?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const c = ref.current!.getContext('2d')!
    drawScreen(c, trial)
    if (masked) {
      c.fillStyle = MASK.fill
      c.fillRect(MASK.x, MASK.y, MASK.width, MASK.height)
    }
    if (!row.points.length) return
    const end = row.points.at(-1)!
    path(c, row.points, '#fff', 7)
    path(c, row.points, '#ed355b', 3)
    circle(c, end.x, end.y, 19, '#ea264435', '#fff', 6)
    circle(c, end.x, end.y, 19, undefined, '#df103e', 3)
    segment(c, end.x - 9, end.y, end.x + 9, end.y, '#c50033', 3)
    segment(c, end.x, end.y - 9, end.x, end.y + 9, '#c50033', 3)
  }, [trial, row, masked])
  return (
    <canvas ref={ref} width={WIDTH} height={HEIGHT} role="img" aria-label={trial.instruction} />
  )
}

function Geometry({ trial, row }: { trial: Trial; row: DecisionRow }) {
  const t = useText()
  const p = row.call.actions[0]
  if (row.call.actions.length !== 1 || p?.type !== 'click' || !row.fullyDelivered) return null
  const g = clickGeometry(trial, p)
  if (!g) return null
  const distance = Number(g.distance.toFixed(1))
  return (
    <div className="click-geometry">
      {g.kind === 'target' ? (
        <>
          <span>
            {t('From target center', '距靶心')} <b>{distance} px</b>
          </span>
          <span>
            {t('Radius', '半径')} {g.radius} px
          </span>
        </>
      ) : (
        <>
          <span>
            {t('Nearest control', '最近控件')} · <b>{g.label}</b>
          </span>
          <span>
            {g.distance === 0
              ? t('Inside', '位于控件内')
              : t(distance + ' px outside', '距边界 ' + distance + ' px')}
          </span>
        </>
      )}
    </div>
  )
}

export function Inspector({
  episodes,
  seek,
  at,
}: {
  episodes: Episode[]
  seek: (at: number) => void
  at: number
}) {
  const t = useText()
  const [lane, setLane] = useState(0)
  const [open, setOpen] = useState(false)
  const [picked, choose] = useState<number | null>(null)
  const ep = episodes[lane]!
  const rows = useMemo(() => decisions(ep), [ep])
  const longest = useMemo(() => repeatedMisses(rows).sort((a, b) => b.length - a.length)[0], [rows])
  const plot = useRef<HTMLDivElement>(null)
  const index =
    picked ??
    Math.max(
      0,
      rows.findIndex((r) => r.outcome === 'miss'),
    )
  const row = rows[index]
  const frames = useMemo(() => (row && open ? inspectFrames(ep, row) : null), [ep, row, open])
  useEffect(() => choose(null), [ep])
  useLayoutEffect(() => {
    const box = plot.current
    const button = box?.children[index] as HTMLElement | undefined
    if (!box || !button) return
    const left = button.getBoundingClientRect().left - box.getBoundingClientRect().left
    if (left < 0 || left + button.offsetWidth > box.clientWidth)
      box.scrollLeft += left - box.clientWidth / 2
  }, [index, open, ep])
  const jump = (i: number) => {
    choose(i)
    seek(rows[i]!.landedAt)
  }
  if (!episodes.some((e) => e.calls.length)) return null
  const action = row?.call.actions.map((a) => a.type).join(' + ')
  const label = (r: DecisionRow) =>
    ({
      miss: t('Missed', '失误'),
      hit: t('Correct', '正确'),
      neutral: t('Other', '其他'),
      pending: t('Not delivered', '未送达'),
    })[r.outcome]
  const maxAge = Math.max(1, ...rows.map((r) => r.landedAt - r.call.capturedAt))
  return (
    <section className="panel inspector">
      <button
        className="section-title toggle-inspect"
        aria-expanded={open}
        onClick={() => {
          const selected = rows.findIndex((r) => r.landedAt === at)
          if (!open && selected !== -1) choose(selected)
          setOpen(!open)
        }}
      >
        <Scan size={20} />
        <strong>{t('Decision inspector', '决策分析')}</strong>
        <span>{t('Compare the screen at capture and execution', '对照截图与执行时的画面')}</span>
        <ChevronDown size={17} />
      </button>
      {open && (
        <div className="inspect-body">
          <div className="inspect-tools">
            {episodes.length > 1 ? (
              <div className="segments">
                {episodes.map((e, i) => (
                  <button
                    key={i}
                    aria-pressed={lane === i}
                    onClick={() => {
                      choose(null)
                      setLane(i)
                    }}
                  >
                    {e.agent.name}
                  </button>
                ))}
              </div>
            ) : (
              <strong>{ep.agent.name}</strong>
            )}
            {row && (
              <div className="actions">
                <button
                  className="icon"
                  aria-label={t('Previous decision', '上次决策')}
                  disabled={index === 0}
                  onClick={() => choose(index - 1)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  {index + 1} / {rows.length}
                </span>
                <button
                  className="icon"
                  aria-label={t('Next decision', '下次决策')}
                  disabled={index === rows.length - 1}
                  onClick={() => choose(index + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
          {row && frames ? (
            <>
              {longest && (
                <div className="repeat-notice">
                  <p>
                    <strong>{t('Repeated misses', '连续重复失误')}</strong> {longest.length}{' '}
                    {t('identical decisions without progress', '次相同决策未取得进展')} ·{' '}
                    {seconds(longest.fromMs)} – {seconds(longest.toMs)}
                  </p>
                  <div className="actions">
                    <button className="link" onClick={() => jump(longest.start)}>
                      {t('First miss', '首次失误')}
                    </button>
                    <button className="link" onClick={() => jump(longest.end)}>
                      {t('Last miss', '末次失误')}
                    </button>
                  </div>
                </div>
              )}
              <div
                className="decision-plot"
                ref={plot}
                role="group"
                aria-label={t('Frame age at delivery', '执行时画面已过去的时间')}
              >
                {rows.map((r, i) => {
                  const age = r.landedAt - r.call.capturedAt
                  const description = i + 1 + ' · ' + label(r) + ' · ' + fmtMs(age)
                  return (
                    <button
                      key={r.index}
                      className={r.outcome}
                      title={description}
                      aria-label={description}
                      aria-pressed={i === index}
                      tabIndex={i === index ? 0 : -1}
                      onClick={() => choose(i)}
                      onKeyDown={(e) => {
                        const next =
                          e.key === 'ArrowLeft'
                            ? i - 1
                            : e.key === 'ArrowRight'
                              ? i + 1
                              : e.key === 'Home'
                                ? 0
                                : e.key === 'End'
                                  ? rows.length - 1
                                  : null
                        if (next === null || !rows[next]) return
                        e.preventDefault()
                        choose(next)
                        ;(plot.current?.children[next] as HTMLButtonElement | undefined)?.focus({
                          preventScroll: true,
                        })
                      }}
                    >
                      <span style={{ height: Math.max(7, (100 * age) / maxAge) + '%' }} />
                    </button>
                  )
                })}
              </div>
              <div className="inspect-frames">
                <figure>
                  <figcaption>
                    {t('Observed', '截图时')}
                    <strong>{seconds(row.call.capturedAt)}</strong>
                  </figcaption>
                  <Picture trial={frames.captured} row={row} masked={ep.agent.view === MASK_ID} />
                  <Geometry trial={frames.captured} row={row} />
                </figure>
                <figure>
                  <figcaption>
                    {row.outcome === 'pending'
                      ? t('At stop', '停止时')
                      : t('Before input', '执行前')}
                    <strong>{seconds(row.landedAt)}</strong>
                  </figcaption>
                  <Picture trial={frames.beforeInput} row={row} />
                  <Geometry trial={frames.beforeInput} row={row} />
                </figure>
              </div>
              <div className="inspect-stats">
                <strong className={row.outcome}>
                  {label(row)} · {action}
                </strong>
                {!!row.points.length && (
                  <span>
                    ({row.points.at(-1)!.x}, {row.points.at(-1)!.y})
                  </span>
                )}
                {row.changed && (
                  <b>
                    <Zap size={14} />
                    {t('Cue changed', '提示已变更')}
                  </b>
                )}
                <span>
                  {t('Decision', '决策')}{' '}
                  {fmtMs(row.call.returnedAt - (row.call.frames?.[0] ?? row.call.capturedAt))}
                </span>
                {row.call.frames && (
                  <span>
                    {t('Frame', '所用帧')} {row.call.frames.indexOf(row.call.capturedAt) + 1} /{' '}
                    {row.call.frames.length}
                  </span>
                )}
                <span>
                  {t('After decision', '决策后')} {fmtMs(row.landedAt - row.call.returnedAt)}
                </span>
                <span>
                  {t('Frame age', '画面时差')} {fmtMs(row.landedAt - row.call.capturedAt)}
                </span>
                <button className="link" onClick={() => seek(row.landedAt)}>
                  {t('Jump to input', '跳至操作')}
                  <ArrowRight size={15} />
                </button>
              </div>
              <p className="muted">
                {t(
                  'Each bar represents one non-wait decision. Height shows elapsed time since capture. The red cross marks the final requested point on both reconstructed screens.',
                  '每根柱对应一次非等待决策，高度代表距截图的时间。红色十字在两张重建画面中标出最后一个操作位置。',
                )}
              </p>
            </>
          ) : (
            <p className="muted">
              {t(
                'This agent returned no pointer or keyboard action.',
                '该 Agent 没有返回指针或键盘操作。',
              )}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
