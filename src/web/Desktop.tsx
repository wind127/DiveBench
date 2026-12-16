import { Fragment, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Download,
  Monitor,
  Play,
  PlayCircle,
  RotateCcw,
  Square,
  Timer,
} from 'lucide-react'
import { DESKTOP_SEEDS, desktopCases } from '../core/desktop'
import { Trial } from '../core/engine'
import {
  type AgentInfo,
  AGENT_INFO,
  type Settings,
  TASKS,
  TASK_INFO,
  timeScale,
} from '../core/spec'
import {
  assertComparable,
  collection,
  type Collection,
  type Episode,
  record,
  verify,
} from '../core/record'
import { summarize } from '../core/metrics'
import { wallClock } from '../core/runner'
import { envFor } from './agents'
import { download, type Race } from './data'
import { View, type Lane } from './Stage'
import {
  CopyCode,
  fmtMs,
  Heading,
  percent,
  reasonLabel,
  seconds,
  taskIcon,
  taskLabel,
  useText,
  Warning,
} from './ui'

type Plan = { agent: AgentInfo; cases: Settings[] }
type Result = { episodes: Episode[]; races: Race[]; stored: boolean; planned: number }
const INTERMISSION = 1500
const total = TASKS.reduce((n, k) => n + TASK_INFO[k].limit, 0)

function ActiveSuite({
  plan,
  finish,
}: {
  plan: Plan
  finish: (episodes: Episode[], planned: number) => void
}) {
  const t = useText()
  const modal = useRef<HTMLDialogElement>(null)
  const stop = useRef<() => void>(() => {})
  const [display, draw] = useState<{ index: number; lane?: Lane; remaining: number }>({
    index: 0,
    remaining: INTERMISSION,
  })
  useEffect(() => {
    const dialog = modal.current!
    dialog.showModal()
    let frame = 0
    let index = 0
    let transition = wallClock()
    let live: { clock: ReturnType<typeof wallClock>; lane: Lane } | undefined
    let ended = false
    const episodes: Episode[] = []
    const append = () => {
      if (!live) return
      episodes.push(record(live.lane.t, plan.agent, envFor(0, true)))
      live = undefined
    }
    const end = (lost = false) => {
      if (ended) return
      ended = true
      cancelAnimationFrame(frame)
      if (live) {
        live.lane.t.press(live.clock.now(), {
          type: 'stop',
          reason: lost ? 'lost_focus' : 'cancelled',
        })
        append()
      }
      finish(episodes, plan.cases.length)
    }
    stop.current = end
    const checkVisibility = () => {
      if (document.hidden) end(true)
    }
    const tick = () => {
      if (ended) return
      const remaining = INTERMISSION - transition.now()
      if (!live && remaining <= 0) {
        const settings = plan.cases[index]
        if (!settings) {
          end()
          return
        }
        const trial = new Trial(settings)
        live = { clock: wallClock(), lane: { t: trial, agent: plan.agent, calls: [] } }
        // Read each input against the same monotonic clock, even between display frames.
        const current = live
        press.current = (event) => {
          if (!ended && current === live) trial.press(current.clock.now(), event)
        }
      }
      if (live) {
        const { clock, lane } = live
        lane.t.tick(clock.now())
        if (lane.t.done) {
          append()
          index++
          transition = wallClock()
          draw({ index, remaining: INTERMISSION })
        } else draw({ index, lane, remaining: lane.t.limit - lane.t.now })
      } else draw({ index, remaining })
      frame = requestAnimationFrame(tick)
    }
    document.addEventListener('visibilitychange', checkVisibility)
    frame = requestAnimationFrame(tick)
    return () => {
      ended = true
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', checkVisibility)
      dialog.close()
    }
  }, [plan])
  const press = useRef<NonNullable<React.ComponentProps<typeof View>['input']>>(() => {})
  const { index, lane, remaining } = display
  const task = plan.cases[index]?.task
  const ending = !task
  return (
    <dialog
      ref={modal}
      className="suite-stage"
      aria-label={t('Desktop suite', '桌面套测')}
      onCancel={(e) => {
        e.preventDefault()
        stop.current()
      }}
    >
      <div className="suite-live">
        <div className="suite-caption">
          <strong>{task ? taskLabel(task, t) : t('Finished', '已结束')}</strong>
          <span>
            {Math.min(index + 1, plan.cases.length)} / {plan.cases.length}
          </span>
          <span>
            <Timer size={17} />
            {seconds(remaining)}
          </span>
        </div>
        <div className="suite-progress">
          {plan.cases.map((_, i) => (
            <i className={i < index ? 'past' : i === index ? 'current' : ''} key={i} />
          ))}
        </div>
        <div className="suite-screen">
          {lane ? (
            <View
              key={index}
              mode="running"
              lanes={[lane]}
              indices={[0]}
              trail={false}
              input={press.current}
            />
          ) : (
            <div className="intermission" role="status">
              <Monitor size={36} />
              <h2>{ending ? t('Suite complete', '套测完成') : t('Get ready', '准备开始')}</h2>
              <p>
                {ending
                  ? t('Stop here. No more input is needed.', '请停止操作。')
                  : t('Wait for the task screen.', '请等待任务画面。')}
              </p>
            </div>
          )}
        </div>
        <div className="suite-caption">
          <span>{plan.agent.name}</span>
          <button className="btn compact" disabled={ending} onClick={() => stop.current()}>
            <Square size={15} />
            {t('Stop suite', '停止套测')}
          </button>
        </div>
      </div>
    </dialog>
  )
}

function CompareStudy({
  episodes,
  open,
}: {
  episodes: Episode[]
  open: (value: Collection) => void
}) {
  const t = useText()
  const [state, setState] = useState<'ready' | 'checking' | 'error'>('ready')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const compare = async () => {
    setState('checking')
    try {
      const { desktopEvidence } = await import('./desktopData')
      const { episodes: reference } = await desktopEvidence()
      const group = collection([...episodes, ...reference])
      assertComparable(group.episodes, true)
      if (!mounted.current) return
      open(group)
      window.location.hash = '#/leaderboard/import/' + encodeURIComponent(episodes[0]!.agent.name)
    } catch {
      if (mounted.current) setState('error')
    }
  }
  return (
    <div className="desktop-compare">
      <div>
        <b>{t('Same 36 tasks', '同一组 36 项任务')}</b>
        <p>
          {t(
            'Compare with the two Playwright controllers on this device. Browser sessions and hardware can differ. Export your own results before leaving this screen.',
            '在本地与两个 Playwright 控制器比较。浏览器会话及硬件可能不同。离开本页前可导出自己的记录。',
          )}
        </p>
      </div>
      <button className="btn" onClick={compare} disabled={state === 'checking'}>
        {state === 'checking' ? t('Checking…', '核验中…') : t('Compare locally', '本地对比')}
      </button>
      {state === 'error' && (
        <Warning>
          {t(
            'Comparison unavailable. Check the study data and use a different name from Playwright Vector or Playwright Pixel.',
            '无法对比。请核验实验数据，并给 Agent 使用有别于 Playwright Vector 或 Playwright Pixel 的名称。',
          )}
        </Warning>
      )}
    </div>
  )
}

export function Desktop({
  params,
  save,
  setImported,
}: {
  params: URLSearchParams
  save: (r: Race[]) => boolean
  setImported: (value: Collection) => void
}) {
  const t = useText()
  const [name, setName] = useState(params.get('name')?.slice(0, 60) ?? 'Desktop agent')
  const [seed, setSeed] = useState(params.get('seed')?.slice(0, 10) ?? '396')
  const [study, chooseStudy] = useState(params.get('set') === 'study')
  const [chosenPace, setPace] = useState<Settings['pace']>(
    params.get('pace') === 'standard' ? 'standard' : 'extended',
  )
  const pace = study ? 'standard' : chosenPace
  const [plan, start] = useState<Plan | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const agent = AGENT_INFO.safeParse({ kind: 'desktop', version: 'self-reported', name })
  const validSeed = study || (/^\d{1,10}$/.test(seed) && Number(seed) <= 2147483647)
  const finish = (episodes: Episode[], planned: number) => {
    start(null)
    if (!episodes.length) return
    const data = verify(collection(episodes))
    const races = data.episodes.map((ep) => ({
      source: 'local' as const,
      episodes: [ep],
      id: crypto.randomUUID(),
      date: Date.now(),
    }))
    setResult({ episodes: data.episodes, races, stored: save(races), planned })
  }
  const score = result ? summarize(result.episodes.map((ep) => ep.metrics)) : null
  const complete =
    result &&
    result.episodes.length === result.planned &&
    result.episodes.every((ep) =>
      ['time_limit', 'completed', 'input_limit'].includes(ep.metrics.reason),
    )
  const prompt = t(
    'Click Start suite once. Operate only inside the task screen. Follow its top instruction and any changes. Each task advances automatically. Wait during transitions. Stop at Suite complete. Do not use other windows, links or system controls.',
    '点击一次「开始套测」。只操作任务画面内部，遵循画面顶部的指令及变更。系统自动切换任务，切换时请等待。看到「套测完成」就停止。不要操作其他窗口、链接或系统控件。',
  )
  return (
    <>
      <a className="link back" href="#/arena">
        <ArrowLeft size={16} />
        {t('Arena', '竞技场')}
      </a>
      <Heading
        title={t('Desktop suite', '桌面套测')}
        sub={
          study
            ? t(
                'Repeat all six tasks on the six seeds from the browser study.',
                '按浏览器实测的六个种子，分别完成六类任务。',
              )
            : t(
                'Six timed tasks for a desktop controller, in one uninterrupted session.',
                '让桌面控制器在一次会话中连续完成六项限时任务。',
              )
        }
      >
        {result ? (
          <>
            <button className="btn" onClick={() => setResult(null)}>
              <RotateCcw />
              {t('Set up again', '重新设置')}
            </button>
            <button className="btn primary" onClick={() => download(result.episodes, 'desktop')}>
              <Download />
              {t('Export suite', '导出套测')}
            </button>
          </>
        ) : (
          <button
            className="btn primary"
            disabled={!agent.success || !validSeed || !!plan}
            onClick={() => {
              if (agent.success)
                start({ agent: agent.data, cases: desktopCases(Number(seed), pace, study) })
            }}
          >
            <Play fill="currentColor" />
            {t('Start suite', '开始套测')}
          </button>
        )}
      </Heading>
      {plan && <ActiveSuite plan={plan} finish={finish} />}
      {result && score ? (
        <section className="panel suite-results">
          <div className="section-title">
            <h2>{complete ? t('Suite complete', '套测完成') : t('Suite stopped', '套测中止')}</h2>
            <span className="subtle">
              {result.episodes[0]!.agent.name} · {t('Self-reported', '自行标注')}
            </span>
          </div>
          {!result.stored && (
            <Warning>
              {t(
                'Storage is full. Export this suite before leaving.',
                '本地空间已满，请在离开前导出数据。',
              )}
            </Warning>
          )}
          <div className="suite-summary">
            {[
              [t('Completed', '已完成'), score.completed + ' / ' + score.count],
              [t('Mean score', '平均分'), score.score.toFixed(1)],
              [t('Accuracy', '准确率'), percent(score.accuracy)],
              [t('Response p50', '响应 p50'), fmtMs(score.responseP50)],
              [
                t('Interrupts handled', '已处理中断'),
                score.interrupted + ' / ' + score.interruptionCount,
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <span className="subtle">{k}</span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          {complete && result.planned > TASKS.length && (
            <CompareStudy episodes={result.episodes} open={setImported} />
          )}
          {result.races.map(({ id, episodes }, index) => {
            const ep = episodes[0]!,
              m = ep.metrics,
              Icon = taskIcon[ep.settings.task]
            return (
              <Fragment key={id}>
                {result.planned > TASKS.length && index % TASKS.length === 0 && (
                  <h3 className="suite-group">
                    {t('Seed ', '种子 ')}
                    {ep.settings.seed}
                  </h3>
                )}
                <a className="suite-row" href={'#/replays/local/' + id}>
                  <strong>
                    <Icon size={18} />
                    {taskLabel(ep.settings.task, t)}
                  </strong>
                  <span className={m.success ? 'success' : 'muted'}>
                    {reasonLabel(m.reason, t)}
                  </span>
                  <span>{seconds(m.durationMs)}</span>
                  <b>{m.score.toFixed(1)}</b>
                  <PlayCircle size={19} />
                </a>
              </Fragment>
            )
          })}
          <p className="footnote">
            {t(
              'Export the JSON to keep all recorded tasks together. Timings exclude the pauses between tasks.',
              '导出 JSON 可一次保存全部已记录任务，计时不含任务间隔。',
            )}
          </p>
        </section>
      ) : (
        <div className="suite-setup">
          <section className="panel suite-info">
            <h2>{t('Controller instructions', '给控制器的指令')}</h2>
            <p>
              {t(
                'Give this prompt to Skydive on a supported Mac or another controller. Keep this tab visible. The first task starts after a short countdown.',
                '在受支持的 Mac 上将下方提示词交给 Skydive，也可以使用其他控制器。保持标签页可见，倒计时后进入第一项。',
              )}
            </p>
            <CopyCode value={prompt} />
            <div className="suite-tasks">
              {TASKS.map((k) => {
                const Icon = taskIcon[k]
                return (
                  <div key={k}>
                    <Icon size={17} />
                    {taskLabel(k, t)}
                    <span>
                      {(TASK_INFO[k].limit * timeScale({ task: k, pace, seed: 0 })) / 1000} s
                    </span>
                  </div>
                )
              })}
            </div>
            <p className="muted">
              {t(
                'A 1.5 s break separates tasks. Hiding the tab stops the suite. Use the arena for a single task or a manual change of instruction.',
                '任务之间间隔 1.5 秒，切出标签页会停止套测。单项测试和手动改指令请前往竞技场。',
              )}
            </p>
            <a className="link" href="#/replays/examples?agent=Codex+browser+pilot">
              <PlayCircle size={16} />
              {t('Watch a six-task browser pilot', '看一次浏览器六项联调')}
            </a>
          </section>
          <section className="panel suite-config">
            <h2>{t('Run settings', '运行设置')}</h2>
            <label className="field">
              {t('Agent name', 'Agent 名称')}
              <input
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!agent.success}
              />
            </label>
            <label className="field">
              {t('Task set', '任务组')}
              <select
                className="control"
                value={study ? 'study' : 'single'}
                onChange={(e) => chooseStudy(e.target.value === 'study')}
              >
                <option value="single">{t('One seed · 6 tasks', '单个种子 · 6 题')}</option>
                <option value="study">{t('Browser study · 36 tasks', '浏览器实测 · 36 题')}</option>
              </select>
            </label>
            {study ? (
              <p className="suite-seeds">
                {t('Fixed seeds', '固定种子')}
                <br />
                <b>{DESKTOP_SEEDS.join(' · ')}</b>
              </p>
            ) : (
              <label className="field">
                {t('Seed', '随机种子')}
                <input
                  value={seed}
                  inputMode="numeric"
                  maxLength={10}
                  onChange={(e) => setSeed(e.target.value)}
                  aria-invalid={!validSeed}
                />
              </label>
            )}
            {(!validSeed || !agent.success) && (
              <Warning>
                {t(
                  'Use a name starting with a letter or digit and a seed between 0 and 2147483647.',
                  '名称请以文字或数字开头，种子为 0 到 2147483647 之间的整数。',
                )}
              </Warning>
            )}
            <div className="setting-line">
              <span>{t('Pace', '节奏')}</span>
              {study ? (
                <b>{t('Standard', '标准')}</b>
              ) : (
                <div className="segments">
                  {(['standard', 'extended'] as const).map((p) => (
                    <button key={p} aria-pressed={pace === p} onClick={() => setPace(p)}>
                      {p === 'standard' ? t('Standard', '标准') : t('Extended', '延长')}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <p>
              {t('Active time up to ', '最长任务时间 ')}
              <b>
                {(total / 1000) *
                  (pace === 'standard' ? 1 : 5) *
                  (study ? DESKTOP_SEEDS.length : 1)}{' '}
                s
              </b>
            </p>
            <p className="muted">
              {t(
                'Only pointer events and supported keys inside the task are logged locally. The agent name is self-reported. The page cannot measure API cost or identify the controller.',
                '仅在本地记录任务内的指针操作和支持的按键。Agent 名称由操作者填写，页面无法识别控制器或测算 API 成本。',
              )}
            </p>
            <div className="actions">
              <a className="link" href="#/guide/desktop">
                {t('Skydive setup', 'Skydive 使用方法')}
              </a>
              <a className="link" href="#/desktop/results">
                <PlayCircle size={16} />
                {t('Browser test results', '浏览器实测回放')}
              </a>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
