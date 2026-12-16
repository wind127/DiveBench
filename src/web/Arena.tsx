import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  ChevronDown,
  Dices,
  HelpCircle,
  Monitor,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Swords,
  UserRound,
  Zap,
} from 'lucide-react'
import { Trial } from '../core/engine'
import { Session, wallClock } from '../core/runner'
import { type Episode, record, collection, verify } from '../core/record'
import {
  type AgentInfo,
  type Input,
  type Settings,
  type Task,
  type Team,
  TASK_INFO,
  TASKS,
  duration,
} from '../core/spec'
import { PILOT_NOTES, type Pilot } from '../agents/vision'
import { makeSensor } from '../render/sensor'
import { agents, basics, browserSurface, envFor, getReader, type Option, webAgent } from './agents'
import { type Board, type Race } from './data'
import { type Lane, Stage } from './Stage'
import { Events, LivePanel } from './Telemetry'
import { PlaybackView } from './Playback'
import {
  AgentMark,
  agentKind,
  goals,
  Heading,
  taskIcon,
  taskLabel,
  Warning,
  useText,
  type Translate,
} from './ui'
import { BoardPreview } from './Board'

type Mode = 'duel' | 'single' | 'human' | 'desktop'
type Running = {
  lanes: Lane[]
  sessions: Session[]
  now: () => number
  manual: boolean
  stop: (lost?: boolean) => void
}
const manualAgent = (mode: Mode, name: string): AgentInfo =>
  mode === 'human'
    ? { name: 'Human', kind: 'human', version: 'manual' }
    : { name: name.trim() || 'Desktop agent', kind: 'desktop', version: 'self-reported' }
const pilotZh: Record<Pilot, string> = {
  vector: '从连续两帧预测目标位置，每次重新读取指令。',
  pixel: '依据当前帧直接操作，不预测目标运动。',
  anchor: '指令变更后仍按最初指定的目的地操作。',
}
function pilotNote(option: Option, t: Translate) {
  if (option.info.kind !== 'vision') return agentKind(option.info, t) + ' · ' + option.info.version
  const key = option.key as Pilot
  return t(PILOT_NOTES[key], pilotZh[key])
}

function AgentSelect({
  lane,
  value,
  options,
  change,
}: {
  lane: number
  value: Option
  options: Option[]
  change: (key: string) => void
}) {
  const t = useText()
  return (
    <label className={'agent-select lane' + lane}>
      <AgentMark name={value.info.name} lane={lane} size={40} />
      <span>
        <small>{lane === 0 ? t('Agent A', '选手 A') : t('Agent B', '选手 B')}</small>
        <strong>{value.info.name}</strong>
      </span>
      <ChevronDown size={18} />
      <select
        aria-label={lane === 0 ? t('Agent A', '选手 A') : t('Agent B', '选手 B')}
        value={value.key}
        onChange={(e) => change(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.info.name} · {agentKind(o.info, t)}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Arena({
  save,
  board,
  boardError,
  taskParam,
}: {
  taskParam?: string | null
  save: (race: Race) => boolean
  board?: Board
  boardError: boolean
}) {
  const t = useText()
  const [task, setTask] = useState<Task>(() => TASKS.find((k) => k === taskParam) ?? 'tracking')
  const [seed, setSeed] = useState('403')
  const [pace, setPace] = useState<Settings['pace']>('standard')
  const [mode, setMode] = useState<Mode>('duel')
  const [delay, setDelay] = useState(200)
  const [options, setOptions] = useState<Option[]>(basics)
  const [a, setA] = useState('vector'),
    [b, setB] = useState('pixel')
  const [desktopName, setDesktopName] = useState('Desktop agent')
  const [run, setRun] = useState<Running | null>(null)
  const ref = useRef<Running | null>(null)
  const [result, setResult] = useState<Race | null>(null)
  const [time, setTime] = useState(0)
  const [busy, setBusy] = useState(false)
  const [warning, warn] = useState('')
  const [help, setHelp] = useState(false)
  const manual = mode === 'human' || mode === 'desktop'
  const validSeed = /^\d{1,10}$/.test(seed) && Number(seed) <= 2147483647
  const settings: Settings = { task, seed: validSeed ? +seed : 0, pace }
  const active = !!run || busy
  const left = options.find((o) => o.key === a)!,
    right = options.find((o) => o.key === b)!
  const selected = mode === 'duel' ? [left, right] : [left]
  const list = manual ? [manualAgent(mode, desktopName)] : selected.map((o) => o.info)
  const available = !manual && selected.some((o) => o.info.kind !== 'vision')
  const preview = () => list.map((agent) => ({ agent, t: new Trial(settings), calls: [] }))
  const clear = () => {
    setResult(null)
    setTime(0)
    warn('')
  }
  const reset = () => {
    clear()
    setA('vector')
    setB('pixel')
    setDelay(200)
    setMode('duel')
    setPace('standard')
    setSeed('403')
    setHelp(false)
  }
  const swap = () => {
    setA(b)
    setB(a)
  }
  useEffect(() => {
    agents()
      .then(setOptions)
      .catch(() => warn(t('Local agent bridge unavailable.', '本地 Agent 服务不可用。')))
    const hide = () => {
      if (document.hidden) ref.current?.stop(true)
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      const previous = ref.current
      ref.current = null
      previous?.stop()
    }
  }, [])
  const start = async () => {
    if (ref.current || active || !validSeed) return
    if (
      mode === 'desktop' &&
      !/^[\p{L}\p{N}][\p{L}\p{N} ._+/@:-]{0,79}$/u.test(desktopName.trim())
    ) {
      warn(t('Use a short agent name with letters or numbers.', '请使用字母、汉字或数字命名。'))
      return
    }
    setBusy(true)
    setHelp(false)
    clear()
    try {
      await document.fonts.load('700 20px DiveSans')
      if (!manual) getReader()
      const env = envFor(delay, manual)
      const drivers = manual
        ? []
        : selected.map((o) => ({ agent: webAgent(o, delay), sensor: makeSensor(browserSurface) }))
      const clock = wallClock()
      const sessions = drivers.map((d) => new Session({ settings, env, ...d, clock }))
      const lanes: Lane[] = manual
        ? preview()
        : sessions.map((s) => ({ agent: s.options.agent.info, t: s.trial, calls: s.calls }))
      let raf = 0
      let resolveManual: (episodes: Episode[]) => void = () => {}
      const work: Promise<Episode[]> = manual
        ? new Promise((resolve) => {
            resolveManual = resolve
          })
        : Promise.all(sessions.map((s) => s.run()))
      let settled = false
      const finishManual = () => {
        if (manual && lanes[0]!.t.done && !settled) {
          settled = true
          resolveManual([record(lanes[0]!.t, lanes[0]!.agent, env)])
        }
      }
      const running: Running = {
        lanes,
        sessions,
        now: clock.now,
        manual,
        stop(lost = false) {
          const reason = lost ? 'lost_focus' : 'cancelled'
          for (const s of sessions) s.cancel(reason)
          if (manual) lanes[0]!.t.press(clock.now(), { type: 'stop', reason })
          finishManual()
          cancelAnimationFrame(raf)
        },
      }
      ref.current = running
      setRun(running)
      setBusy(false)
      const tick = () => {
        if (ref.current !== running) return
        for (const s of sessions) s.refresh()
        if (manual) {
          lanes[0]!.t.tick(clock.now())
          finishManual()
        }
        setTime(Math.max(...lanes.map((l) => l.t.now)))
        if (lanes.some((l) => !l.t.done)) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      const episodes = await work
      if (ref.current !== running) return
      cancelAnimationFrame(raf)
      ref.current = null
      setRun(null)
      verify(collection(episodes))
      const race: Race = { id: crypto.randomUUID(), source: 'local', date: Date.now(), episodes }
      setResult(race)
      if (!save(race))
        warn(
          t(
            'Storage is full. Export this match before leaving.',
            '本地存储空间不足，请在离开前导出本场记录。',
          ),
        )
      else if (episodes.some((ep) => ep.metrics.reason === 'agent_error'))
        warn(
          t(
            'An agent did not return a valid action. Check the local bridge and model setup.',
            'Agent 没有返回有效操作，请检查本地服务和模型配置。',
          ),
        )
      else if (episodes.some((ep) => ep.metrics.reason === 'lost_focus'))
        warn(
          t(
            'The tab was hidden. This match is excluded from comparisons.',
            '页面转入后台，本场仅保留记录，不参与比较。',
          ),
        )
    } catch (err) {
      ref.current?.stop()
      ref.current = null
      setRun(null)
      setTime(0)
      warn(
        t(
          'Could not complete this match. Check the agent configuration.',
          '比赛未能完成，请检查 Agent 配置。',
        ),
      )
      console.error(err)
    } finally {
      setBusy(false)
    }
  }
  const input = (event: Input) => {
    if (run?.manual) run.lanes[0]!.t.press(run.now(), event)
  }
  const steer = (team: Team) => {
    if (!run) return
    const now = run.now()
    for (const lane of run.lanes) lane.t.press(now, { type: 'steer', team })
    setTime(now)
  }
  const taskName = taskLabel(task, t)
  return (
    <>
      <Heading
        title={t('Live arena', '实时竞技场')}
        sub="The arena for real-time computer-use agents."
      >
        {!result && (
          <label className="btn mode-select">
            {mode === 'duel' ? (
              <Swords />
            ) : mode === 'human' ? (
              <UserRound />
            ) : mode === 'desktop' ? (
              <Monitor />
            ) : (
              <Zap />
            )}
            <select
              disabled={active}
              value={mode}
              onChange={(e) => {
                clear()
                setMode(e.target.value as Mode)
              }}
              aria-label={t('Match mode', '比赛模式')}
            >
              <option value="duel">{t('Head-to-head', '双 Agent 对战')}</option>
              <option value="single">{t('Single agent', '单 Agent 评测')}</option>
              <option value="human">{t('Play yourself', '亲自操作')}</option>
              <option value="desktop">{t('Desktop agent', '桌面 Agent')}</option>
            </select>
            <ChevronDown size={16} />
          </label>
        )}
        {result && (
          <button className="btn" onClick={clear}>
            <SlidersHorizontal />
            {t('Match setup', '比赛设置')}
          </button>
        )}
        {run ? (
          <button className="btn danger" onClick={() => run.stop()}>
            <Square fill="currentColor" />
            {t('Stop match', '停止比赛')}
          </button>
        ) : (
          <button className="btn primary start" disabled={busy || !validSeed} onClick={start}>
            {result ? <RotateCcw /> : <Play fill="currentColor" />}
            {result ? t('Run again', '再次运行') : t('Start match', '开始比赛')}
          </button>
        )}
      </Heading>
      <div className="courses" role="group" aria-label={t('Task', '任务')}>
        {TASKS.map((type) => {
          const Icon = taskIcon[type]
          return (
            <button
              key={type}
              disabled={active}
              className={task === type ? 'selected' : ''}
              onClick={() => {
                clear()
                setTask(type)
              }}
              aria-pressed={task === type}
            >
              <Icon size={18} />
              {taskLabel(type, t)}
            </button>
          )
        })}
      </div>
      {warning && <Warning>{warning}</Warning>}
      {result ? (
        <PlaybackView key={result.id} episodes={result.episodes} finished />
      ) : (
        <>
          <div className="workspace">
            <Stage
              mode={run ? 'running' : 'setup'}
              time={time}
              end={duration(settings)}
              lanes={run?.lanes ?? preview()}
              input={run?.manual ? input : undefined}
              steer={run ? steer : undefined}
            />
            {run ? (
              <LivePanel lanes={run.lanes} />
            ) : (
              <aside className="panel setup">
                <div className="section-title">
                  <h2>{t('Match setup', '比赛设置')}</h2>
                  <button
                    className="icon"
                    onClick={reset}
                    title={t('Reset settings', '重置设置')}
                    aria-label={t('Reset settings', '重置设置')}
                  >
                    <RotateCcw />
                  </button>
                </div>
                <div className="setup-body">
                  {manual ? (
                    <div className="manual-intro">
                      {mode === 'desktop' ? (
                        <>
                          <label className="field">
                            {t('Agent name', 'Agent 名称')}
                            <input
                              maxLength={60}
                              value={desktopName}
                              onChange={(e) => setDesktopName(e.target.value)}
                            />
                          </label>
                          <p>
                            {t(
                              'Have the desktop agent start the match and follow the instructions inside the screen. These runs are self-reported.',
                              '让桌面 Agent 点击开始并遵循画面内指令。记录由操作者自行标注。',
                            )}
                          </p>
                          <div className="actions">
                            <a
                              href={
                                '#/desktop?' +
                                new URLSearchParams({ name: desktopName, seed, pace })
                              }
                              className="link"
                            >
                              {t('Run all six tasks', '连续测六项')}
                            </a>
                            <a href="#/guide/desktop" className="link">
                              {t('Skydive setup', 'Skydive 使用方法')}
                            </a>
                          </div>
                        </>
                      ) : (
                        <>
                          <h3>{taskName}</h3>
                          <p>{t(TASK_INFO[task].goal, goals[task])}</p>
                          <p>
                            {t(
                              'Click, drag or type directly on the task screen.',
                              '可直接在画面内点击、拖动或输入数字。',
                            )}
                          </p>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="agents">
                      <AgentSelect
                        lane={0}
                        options={options}
                        value={left}
                        change={(key) => (key === b ? swap() : setA(key))}
                      />
                      {mode === 'duel' && (
                        <>
                          <div className="versus">
                            <span>vs</span>
                            <button
                              className="icon"
                              onClick={swap}
                              title={t('Swap agents', '交换选手')}
                              aria-label={t('Swap agents', '交换选手')}
                            >
                              <ArrowLeftRight />
                            </button>
                          </div>
                          <AgentSelect
                            lane={1}
                            options={options}
                            value={right}
                            change={(key) => (key === a ? swap() : setB(key))}
                          />
                        </>
                      )}
                      {mode === 'single' && <p className="single-note">{pilotNote(left, t)}</p>}
                    </div>
                  )}
                  <div className="settings">
                    <div className="setting-line">
                      <label htmlFor="seed">{t('Seed', '随机种子')}</label>
                      <div className={'seed ' + (validSeed ? '' : 'invalid')}>
                        <input
                          id="seed"
                          value={seed}
                          disabled={active}
                          inputMode="numeric"
                          maxLength={10}
                          onChange={(e) => setSeed(e.target.value)}
                          aria-invalid={!validSeed}
                        />
                        <button
                          className="icon"
                          onClick={() => setSeed(String(Math.floor(Math.random() * 99999) + 1))}
                          aria-label={t('Random seed', '随机生成种子')}
                        >
                          <Dices />
                        </button>
                      </div>
                    </div>
                    {!validSeed && (
                      <p className="error">
                        {t(
                          'Enter an integer from 0 to 2147483647.',
                          '请输入 0 到 2147483647 之间的整数。',
                        )}
                      </p>
                    )}
                    <div className="setting-line">
                      <span>{t('Pace', '节奏')}</span>
                      <div className="segments">
                        {(['standard', 'extended'] as const).map((p) => (
                          <button key={p} aria-pressed={pace === p} onClick={() => setPace(p)}>
                            {p === 'standard' ? t('Standard', '标准') : t('Extended', '延长')}
                          </button>
                        ))}
                      </div>
                    </div>
                    {!manual && (
                      <div className="delay">
                        <div className="setting-line">
                          <label htmlFor="delay">{t('Added delay', '附加延迟')}</label>
                          <output htmlFor="delay">{delay} ms</output>
                        </div>
                        <input
                          style={{ '--percent': delay / 6 + '%' } as React.CSSProperties}
                          id="delay"
                          type="range"
                          min={0}
                          max={600}
                          step={20}
                          value={delay}
                          onChange={(e) => setDelay(+e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                  <button className="hint" aria-expanded={help} onClick={() => setHelp(!help)}>
                    <HelpCircle size={16} />
                    {t('How this match works', '本场比赛规则')}
                    <ChevronDown size={16} />
                  </button>
                  {help && (
                    <div className="details">
                      <p>{t(TASK_INFO[task].goal, goals[task])}</p>
                      {!manual &&
                        selected.map((o) => (
                          <p key={o.key}>
                            <b>{o.info.name}</b> {pilotNote(o, t)}
                          </p>
                        ))}
                      {task === 'tracking' && !manual && (
                        <a className="link" href="#/lab">
                          {t('Explore the effect of input delay', '查看输入延迟实验')}
                        </a>
                      )}
                      <p>
                        {t(
                          'Extended gives five times the time and slows timed changes. Added delay starts after each decision.',
                          '延长模式将任务时限和环境变化间隔拉长至五倍。附加延迟从决策返回后开始。',
                        )}
                      </p>
                    </div>
                  )}
                </div>
              </aside>
            )}
          </div>
          {available && !run && (
            <Warning>
              {t(
                'External agents receive task screenshots through the local bridge. Provider charges may apply.',
                '外部 Agent 会通过本地服务接收任务截图，模型服务可能收费。',
              )}
            </Warning>
          )}
          {run ? <Events lanes={run.lanes} /> : <BoardPreview board={board} error={boardError} />}
        </>
      )}
    </>
  )
}
