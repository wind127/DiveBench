import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle, Download, LoaderCircle, Play } from 'lucide-react'
import { bytesUrl, desktopEvidence } from './desktopData'
import { desktopStudy, DESKTOP_SEEDS, DESKTOP_POLICIES, type Landing } from '../core/desktop'
import { type Episode } from '../core/record'
import { type Task, TASKS } from '../core/spec'
import { AgentMark, Heading, REPO, taskLabel, useText, Warning } from './ui'
import { PlaybackView } from './Playback'
import './desktop-study.css'

type Study = ReturnType<typeof desktopStudy>
const names = ['Vector', 'Pixel']
const pp = (n: number) => Number((n * 100).toFixed(1))
type Focused = { lane: number; wave: number }

// The radius maps to 20 units. Very distant misses stay visible at the edge.
function TargetPlot({ point }: { point: Landing | null }) {
  const scale = point ? Math.min(20 / point.radius, 44 / Math.max(1, point.distance)) : 0
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true">
      <circle r="41" fill="none" stroke="#d4dfe9" strokeDasharray="3 4" />
      <circle r="20" fill="#fff0ad" stroke="#c59720" />
      <path d="M-5 0H5M0-5V5" stroke="#ab7e0a" />
      {point ? (
        <g transform={'translate(' + point.dx * scale + ' ' + point.dy * scale + ')'}>
          {point.hit ? (
            <circle r="6" fill="currentColor" stroke="white" />
          ) : (
            <path
              d="M-5 -5L5 5M-5 5L5 -5"
              stroke="#c5304d"
              strokeLinecap="round"
              style={{ strokeWidth: 4 }}
            />
          )}
        </g>
      ) : (
        <path d="M-8 0H8" stroke="#576982" />
      )}
    </svg>
  )
}

function FirstClicks({
  study,
  seed,
  focus,
  choose,
}: {
  study: Study
  seed: number
  focus: Focused | null
  choose: (x: Focused) => void
}) {
  const t = useText()
  return (
    <section className="panel first-clicks">
      <div className="section-title">
        <h2>{t('First click by wave', '各轮首次点击')}</h2>
        <span>
          {t('Seed ', '种子 ')}
          {seed}
        </span>
      </div>
      {study.policies.map(({ runs }, lane) => {
        const data = runs.find((run) => run.seed === seed)!
        return (
          <div className="landing-row" key={lane}>
            <strong>
              <AgentMark name={names[lane]!} lane={lane} size={27} />
              {names[lane]}
            </strong>
            {data.landings.map((p, wave) => {
              const result = p
                ? p.hit
                  ? t('Hit', '命中')
                  : t('Miss', '未命中')
                : t('No click', '未点击')
              const distance = p ? Math.round(p.distance) + ' px' : '—'
              const label =
                names[lane] + t(' wave ', ' 轮次 ') + (wave + 1) + ' ' + distance + ' · ' + result
              return (
                <button
                  key={wave}
                  title={label}
                  aria-label={label}
                  disabled={!p}
                  aria-pressed={focus?.lane === lane && focus.wave === wave}
                  onClick={() => choose({ wave, lane })}
                >
                  <span>{wave + 1} </span>
                  <TargetPlot point={p} />
                  <b>{distance}</b>
                </button>
              )
            })}
          </div>
        )
      })}
      <p className="lab-caption">
        {t(
          'The yellow disk is the target at input time. Select a dot (hit) or cross (miss) to see that instant. Distances from the center use screen pixels. Marks beyond 2.2 radii sit at the edge.',
          '黄色实心圆表示操作生效时的目标。选择任一命中点或未命中的叉号，回看点击瞬间。数字是落点到圆心的像素距离，超过 2.2 倍半径的标记显示在外缘。',
        )}
      </p>
    </section>
  )
}

function Totals({ study }: { study: Study }) {
  const t = useText()
  const { policies, first } = study.summary
  const rows: [string, (s: (typeof policies)[number]) => string][] = [
    [t('Tasks completed', '完成任务'), (s) => s.completed + ' / ' + s.count],
    [t('Targets hit', '命中目标'), (s) => s.hits + ' / ' + s.targets],
    [t('Hit on first click', '首击命中'), (s) => s.firstHits + ' / ' + s.targets],
    [t('Tracking clicks', '动态点击次数'), (s) => String(s.attempts)],
    [
      t('First-click error p50', '首次偏差 p50'),
      (s) => (s.medianPx === null ? '—' : s.medianPx.toFixed(1) + ' px'),
    ],
  ]
  return (
    <section className="panel desktop-totals">
      <div className="section-title">
        <h2>{t('All seeds', '全体种子')}</h2>
        <span>
          {policies.reduce((n, p) => n + p.count, 0)} {t('episodes', '局')}
        </span>
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('Measure', '指标')}</th>
            {names.map((name) => (
              <th scope="col" key={name}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, get]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {policies.map((s) => (
                <td key={s.name}>{get(s)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="lab-caption">
        {t('Vector minus Pixel on first clicks', '首击命中率差值，Vector 减 Pixel')}{' '}
        <strong>
          {pp(first.difference)} {t('pp', '个百分点')}
        </strong>
        {first.ci95 && (
          <>
            <br />
            {t('Paired 95% interval', '配对 95% 置信区间')} [{first.ci95.map(pp).join(', ')}]
          </>
        )}
      </p>
    </section>
  )
}

function Validated({
  episodes,
  study,
  params,
}: {
  episodes: Episode[]
  study: Study
  params: URLSearchParams
}) {
  const t = useText()
  const option = Number(params.get('seed'))
  const [seed, setSeed] = useState(DESKTOP_SEEDS.includes(option) ? option : DESKTOP_SEEDS[0]!)
  const [task, setTask] = useState<Task>(TASKS.find((k) => k === params.get('task')) ?? 'tracking')
  const [focus, setFocus] = useState<Focused | null>(() => {
    const lane = names.indexOf(params.get('agent') ?? ''),
      wave = Number(params.get('wave')) - 1
    return task === 'tracking' && lane >= 0 && Number.isInteger(wave) && wave >= 0 && wave < 5
      ? { lane, wave }
      : null
  })
  const [reset, setReset] = useState(0)
  const replay = useRef<HTMLDivElement>(null)
  const update = (key: Task, n: number, point: Focused | null = null) => {
    setTask(key)
    setSeed(n)
    setFocus(point)
    setReset((prev) => prev + 1)
    window.history.replaceState(
      null,
      '',
      '#/desktop/results?task=' +
        key +
        '&seed=' +
        n +
        (point ? '&agent=' + names[point.lane] + '&wave=' + (point.wave + 1) : ''),
    )
    if (point) replay.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }
  const pair = useMemo(
    () =>
      DESKTOP_POLICIES.map((name) =>
        episodes.find(
          (e) => e.agent.name === name && e.settings.task === task && e.settings.seed === seed,
        )!,
      ),
    [episodes, task, seed],
  )
  const at = focus
    ? study.policies[focus.lane]!.runs.find((r) => r.seed === seed)!.landings[focus.wave]?.at
    : 0
  return (
    <>
      <Heading
        title={t('Browser test results', '浏览器实测回放')}
        sub={t(
          'Two screenshot controllers in a real browser. Six held-out seeds, with the start order reversed on alternate seeds.',
          '两种截图策略在真实浏览器中完成六组新种子测试，各组轮流先跑。',
        )}
      >
        <a className="btn" href={bytesUrl} download="divebench-desktop.json">
          <Download />
          {t('Evidence', '原始记录')}
        </a>
        <a className="btn primary" href="#/desktop?set=study">
          <Play />
          {t('Test an agent', '测试 Agent')}
        </a>
      </Heading>
      <div className="desktop-study">
        <FirstClicks
          study={study}
          seed={seed}
          focus={focus}
          choose={(p) => update('tracking', seed, p)}
        />
        <Totals study={study} />
      </div>
      <div ref={replay} className="desktop-pair">
        <div className="section-title">
          <h2>{t('Paired replay', '对照回放')}</h2>
          <div className="actions">
            <select
              className="control"
              aria-label={t('Replay task', '回放任务')}
              value={task}
              onChange={(e) => update(e.target.value as Task, seed)}
            >
              {TASKS.map((k) => (
                <option key={k} value={k}>
                  {taskLabel(k, t)}
                </option>
              ))}
            </select>
            <select
              className="control"
              aria-label={t('Replay seed', '回放种子')}
              value={seed}
              onChange={(e) => update(task, Number(e.target.value))}
            >
              {DESKTOP_SEEDS.map((s) => (
                <option key={s} value={s}>
                  {t('Seed ', '种子 ')}
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
        <PlaybackView key={reset} episodes={pair} initialAt={at} />
      </div>
      <section className="panel lab-method">
        <div className="section-title">
          <h2>{t('How this was measured', '实测方法')}</h2>
          <span className="proof-ok">
            <CheckCircle size={16} />
            {t('Verified from inputs', '已按操作复算')}
          </span>
        </div>
        <p>
          {t(
            'Playwright captured the visible task and read its accessible instruction. Pixel used the observed location. Vector estimated screenshot delay and motion. Both sent browser pointer and keyboard events. A target counts at most once, even after retries. The first-click rate includes waves with no attempt. Distance uses the first scored pointer attempt in each observed wave.',
            'Playwright 截取任务画面并读取无障碍指令。Pixel 使用截图中的位置，Vector 估计截图耗时及移动速度。两者都向浏览器发出真实指针和键盘事件。每个目标即使重试也只计一次命中。首击命中率包含没有出手的轮次，距离只统计有操作的轮次。',
          )}
        </p>
        <p>
          {t(
            'These traces record delivered events. Desktop controller names are self-reported. The browser cannot verify agent identity, frame capture time or cost. This study stays outside the ranked tracks. It contains no Skydive runs.',
            '记录包含实际生效的事件。桌面控制器名称由操作者填写，浏览器无法独立核实身份、截图时间和成本。本实验独立于榜单，未测试 Skydive。',
          )}
        </p>
        <div className="actions">
          <a
            className="link"
            href={REPO + '/blob/main/docs/EXPERIMENTS.md#repeat-the-desktop-validation'}
          >
            {t('Reproduction steps', '复现步骤')}
          </a>
          <a className="link" href="#/lab">
            {t('Controlled delay experiment', '受控延迟实验')}
          </a>
        </div>
      </section>
    </>
  )
}

export default function DesktopResults({ params }: { params: URLSearchParams }) {
  const t = useText()
  const [data, setData] = useState<{ episodes: Episode[]; study: Study }>()
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    desktopEvidence()
      .then((result) => {
        if (active) setData(result)
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
    }
  }, [])
  return (
    <>
      <a className="link back" href="#/desktop">
        <ArrowLeft size={16} />
        {t('Desktop suite', '桌面套测')}
      </a>
      {error ? (
        <Warning>
          {t('Desktop evidence did not pass verification.', '桌面记录未能通过核验。')}
        </Warning>
      ) : data ? (
        <Validated {...data} params={params} />
      ) : (
        <p className="muted">
          <LoaderCircle className="spin" />
          {t('Replaying inputs…', '正在重放操作…')}
        </p>
      )}
    </>
  )
}
