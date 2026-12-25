import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Crosshair,
  Download,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Workflow,
} from 'lucide-react'
import { restore } from '../core/engine'
import type { Episode } from '../core/record'
import { type Task, TASK_INFO, TASKS } from '../core/spec'
import { type Board, loadTrack } from './data'
import { publicReplay } from './links'
import { View } from './Stage'
import { CopyCode, REPO, taskIcon, taskLabel, INSTALL, useDeployPrompt, useText } from './ui'
import './home.css'

const SEED = 9638
const controllers = ['First frame', 'Latest frame']
const vercel = 'https://vercel.com/new/clone?repository-url=' + encodeURIComponent(REPO)
const start = 9170
const roundedSeconds = (ms: number) => (ms / 1000).toFixed(2)

/** The demo uses the recorded event times and the same renderer as public replays. */
function Duel({ pair }: { pair: Episode[] }) {
  const t = useText()
  const end = pair[0]!.metrics.durationMs
  const [at, seek] = useState(start)
  const [playing, play] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [visible, setVisible] = useState(true)
  const card = useRef<HTMLDivElement>(null)
  const cursor = useRef(start)
  const set = (ms: number) => {
    cursor.current = ms
    seek(ms)
  }
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting))
    observer.observe(card.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!playing || !visible) return
    let id = 0,
      last = performance.now()
    const next = (now: number) => {
      if (now - last >= 32) {
        if (!document.hidden) set((cursor.current + Math.round(Math.min(100, now - last))) % end)
        last = now
      }
      id = requestAnimationFrame(next)
    }
    id = requestAnimationFrame(next)
    return () => cancelAnimationFrame(id)
  }, [playing, visible, end])
  const lanes = pair.map(({ settings, events, agent, calls }) => ({
    t: restore(settings, events, at),
    agent,
    calls,
  }))
  const href = publicReplay(pair[0]!, 'stream', at) + '&with=Latest+frame'
  return (
    <div className="demo-deck" ref={card}>
      <div className="demo-strip">
        <span>
          <i />
          {t('Recorded duel', '对战实录')}
        </span>
        <span>
          {t('Seed ', '种子 ')}
          {SEED}
        </span>
        <a href={href}>
          {t('Inspect replay', '检查回放')}
          <ArrowUpRight size={15} />
        </a>
      </div>
      <View lanes={lanes} indices={[0, 1]} mode="replay" trail />
      <div className="demo-controls">
        <button
          onClick={() => play(!playing)}
          aria-label={playing ? t('Pause demo', '暂停演示') : t('Play demo', '播放演示')}
        >
          {playing ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
        </button>
        <button
          onClick={() => {
            set(0)
            play(true)
          }}
          aria-label={t('Restart demo', '从头播放')}
        >
          <RotateCcw size={15} />
        </button>
        <input
          type="range"
          min={0}
          max={end}
          value={at}
          style={{ '--progress': (100 * at) / Math.max(1, end) + '%' } as CSSProperties}
          aria-label={t('Demo position', '演示进度')}
          aria-valuetext={roundedSeconds(at) + ' s'}
          onChange={(e) => {
            play(false)
            set(+e.target.value)
          }}
        />
        <span>
          {roundedSeconds(at)} / {end / 1000} s
        </span>
      </div>
    </div>
  )
}

function PromptButton() {
  const t = useText()
  const value = useDeployPrompt()
  const [status, set] = useState<'idle' | 'copied' | 'manual'>('idle')
  useEffect(() => {
    if (status !== 'copied') return
    const timer = setTimeout(() => set('idle'), 2800)
    return () => clearTimeout(timer)
  }, [status])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      set('copied')
    } catch {
      set('manual')
      document.getElementById('deploy-prompt')?.scrollIntoView({ block: 'center' })
    }
  }
  return (
    <button type="button" className="btn deploy-copy" onClick={copy} aria-live="polite">
      {status === 'copied' ? <Check /> : <Copy />}
      {status === 'copied'
        ? t('Copied for Codex', '已复制，粘贴到 Codex')
        : status === 'manual'
          ? t('Copy below', '请在下方复制')
          : t('Copy deploy prompt', '复制部署提示词')}
    </button>
  )
}

function Finding({ sample }: { sample: Episode[] }) {
  const t = useText()
  const groups = controllers.map((name) => sample.filter((ep) => ep.agent.name === name))
  const results = groups.map((group) => {
    const tracking = group.filter((ep) => ep.settings.task === 'tracking')
    return {
      total: tracking.length * 5,
      hits: tracking.reduce((n, e) => n + e.metrics.correct, 0),
      completed: group.filter((ep) => ep.metrics.success).length,
      count: group.length,
    }
  })
  const [first, latest] = results
  if (!first || !latest || !first.total || !first.hits || first.completed !== latest.completed)
    return null
  return (
    <section className="home-finding" aria-labelledby="finding-title">
      <div>
        <span className="home-kicker">
          <Activity />
          {t('What completion rates miss', '完成率没告诉你的事')}
        </span>
        <h2 id="finding-title">
          {t('Both finished ', '两边都完成了 ')}
          <em>
            {first.completed}/{first.count}
          </em>
          {t(' tasks.', ' 题。')}
        </h2>
        <p>
          {t(
            'Both controllers waited 240 ms. One used the first screenshot. The other kept reading new frames and hit ',
            '两个控制器都等待 240 毫秒。一个看首帧，另一个持续读取新画面，后者命中的移动目标数是前者的 ',
          )}
          <strong>{Number((latest.hits / first.hits).toFixed(2))}×</strong>
          {t(' as many moving targets.', '。')}
        </p>
        <a
          className="link"
          href="#/replays/stream?agent=First+frame&with=Latest+frame&task=tracking"
        >
          {t('Compare all six races', '对照六组实测回放')}
          <ArrowRight size={16} />
        </a>
      </div>
      <figure className="hit-comparison">
        <figcaption>
          {t('Moving targets hit', '移动目标命中数')}
          <span>{t('6 seeds · 5 targets each', '6 个种子 · 每组 5 个目标')}</span>
        </figcaption>
        {results.map((result, i) => (
          <div className={'home-bar home-bar-' + i} key={i}>
            <span>{i ? t('Latest frame', '最新帧') : t('First frame', '首帧')}</span>
            <div aria-hidden="true">
              {Array.from({ length: result.total }, (_, k) => (
                <i key={k} className={k < result.hits ? 'on' : ''} />
              ))}
            </div>
            <b>
              {result.hits}
              <small>/{result.total}</small>
            </b>
          </div>
        ))}
      </figure>
    </section>
  )
}

const moments: Record<Task, number> = {
  tracking: 7300,
  drag: 530,
  menu: 1120,
  popup: 1575,
  sequence: 1740,
  redirect: 3320,
}
function Scenes({ sample }: { sample: Episode[] }) {
  const t = useText()
  const [task, choose] = useState<Task>('popup')
  const notes: Record<Task, string> = {
    tracking: t(
      'A target moves while the agent thinks. Measure how far the click lands from the target center.',
      'Agent 思考时目标仍在移动。检查点击生效时距靶心还有多远。',
    ),
    drag: t(
      'A folder drifts while a file is held. Check where the pointer was pressed, how it moved and where it let go.',
      '拖动文件时，文件夹也在移动。逐步核查按下、移动和松开的位置。',
    ),
    menu: t(
      'A menu label also appears in the instruction. See whether the agent clicks the button or the read-only text.',
      '指令中也有菜单名称。检查 Agent 点的是菜单按钮，还是只读的指令文字。',
    ),
    popup: t(
      'A dialog appears mid-task. Time how quickly the agent handles it and whether it returns to the export.',
      '导出途中突然出现弹窗。记录 Agent 花了多久处理，以及关闭后能否继续保存。',
    ),
    sequence: t(
      'One wrong digit can spoil a form. Separate the steps completed from the final submission.',
      '一个数字输错就可能提交失败。分别查看每一步的进度和最终提交结果。',
    ),
    redirect: t(
      'The destination changes mid-decision. See whether the next click follows the new request or the old one.',
      '决策进行到一半时用户改了主意。下一次点击会遵循新指令，还是执行旧操作？',
    ),
  }
  const episode = sample.find(
    (e) => e.settings.task === task && e.settings.seed === SEED && e.agent.name === controllers[0],
  )
  if (!episode) return null
  const at = moments[task]
  const lane = {
    agent: episode.agent,
    calls: episode.calls,
    t: restore(episode.settings, episode.events, at),
  }
  return (
    <section className="home-scenes" aria-labelledby="scene-title">
      <div className="scene-nav">
        <span className="home-kicker">
          <Crosshair />
          {t('Interactive tasks', '交互任务')}
        </span>
        <h2 id="scene-title">{t('Try the six tasks', '试试六类任务')}</h2>
        <div
          className="scene-choice"
          role="group"
          aria-label={t('Choose a task to preview', '选择任务预览')}
        >
          {TASKS.map((k) => {
            const Icon = taskIcon[k]
            return (
              <button key={k} aria-pressed={task === k} onClick={() => choose(k)}>
                <Icon size={19} />
                {taskLabel(k, t)}
                <span>{TASK_INFO[k].limit / 1000} s</span>
                <ChevronRight size={16} />
              </button>
            )
          })}
        </div>
      </div>
      <div className="scene-view">
        <View lanes={[lane]} indices={[0]} mode="replay" trail />
        <div aria-live="polite">
          <p>{notes[task]}</p>
          <div className="actions">
            <a className="btn primary" href={'#/arena?task=' + task}>
              {t('Try this task', '进入本项任务')}
              <ArrowRight />
            </a>
            <a className="link" href={publicReplay(episode, 'stream', at)}>
              {t('Watch example', '回放示例')}
              <Play size={15} />
            </a>
            {task === 'redirect' && (
              <a className="link" href="#/lab/interrupt?offset=120&seed=396">
                {t('Inspect a change', '查看改派实验')}
                <ArrowUpRight size={15} />
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function CaseStudies() {
  const t = useText()
  return (
    <section className="home-cases" aria-labelledby="case-title">
      <header>
        <div>
          <span className="home-kicker">
            <Monitor />
            {t('Local vision models · one GPU', '本地视觉模型 · 同一块 GPU')}
          </span>
          <h2 id="case-title">{t('Three failures you can replay', '三种失误，逐帧还原')}</h2>
        </div>
        <a className="link" href="#/leaderboard/realtime">
          {t('Full leaderboard', '完整排行榜')}
          <ArrowRight size={16} />
        </a>
      </header>
      <div className="home-paths">
        <a href="#/lab/conditions?mode=decoder&agent=UI-Venus+1.5+2B&task=sequence&seed=396">
          <h3>
            UI-Venus 1.5 2B
            <ArrowUpRight size={18} />
          </h3>
          <strong>
            1 → 22 <small>/ 72</small>
          </strong>
          <p>
            {t(
              'Tasks completed. Requiring a valid action format helped the model submit forms.',
              '完成题数。对动作格式加上约束后，模型成功提交了所有表单。',
            )}
          </p>
        </a>
        <a href="#/lab/menu?model=owl&seed=7166">
          <h3>
            GUI-Owl 1.5 2B
            <ArrowUpRight size={18} />
          </h3>
          <strong>
            4 → 12 <small>/ 12</small>
          </strong>
          <p>
            {t(
              'Menus completed. Hiding the duplicate instruction in the image changed where the model clicked.',
              '完整通过的菜单数。遮住截图中重复出现的指令文字，模型点击的位置也发生了变化。',
            )}
          </p>
        </a>
        <a href="#/replays/extended/sequence-3756-extended-canvas-node-wall-0-80-1024-0?agent=Qwen3-VL+2B&task=sequence&at=3838">
          <h3>
            Qwen3-VL 2B
            <ArrowUpRight size={18} />
          </h3>
          <strong>
            249 <small>{t('misses', '次误点')}</small>
          </strong>
          <p>
            {t(
              'On one extended task the agent kept clicking the same empty spot for over 70 seconds.',
              '时限延长后，在一轮填表任务里，模型对着同一处空白连续点了 70 多秒。',
            )}
          </p>
        </a>
      </div>
    </section>
  )
}

function GetStarted() {
  const t = useText()
  const prompt = useDeployPrompt()
  return (
    <section id="deploy-prompt" className="home-deploy" aria-labelledby="deploy-title">
      <div>
        <span className="home-kicker">
          <Workflow />
          {t('Open source · MIT', 'MIT 开源项目')}
        </span>
        <h2 id="deploy-title">{t('Run your own arena', '部署自己的竞技场')}</h2>
        <p>
          {t(
            'Paste this prompt into Codex. The local site includes the arena, all public results and the replay tools. No model key required.',
            '把这句提示词粘贴给 Codex。本地版包含竞技场、公开数据和回放工具，无需模型密钥。',
          )}
        </p>
        <div className="actions">
          <a href="#/guide/agents" className="link">
            {t('Connect your agent', '接入自己的 Agent')}
            <ArrowRight size={16} />
          </a>
          <a href={vercel} className="link" target="_blank" rel="noreferrer">
            {t('Deploy on Vercel', '部署到 Vercel')}
            <ArrowUpRight size={16} />
          </a>
          <a href={REPO + '/releases/latest'} className="link">
            {t('Offline download', '下载离线包')}
            <Download size={15} />
          </a>
        </div>
      </div>
      <div className="deploy-steps">
        <h3>{t('One-line prompt', '一句话部署')}</h3>
        <CopyCode value={prompt} />
        <h3>
          {t('Or use a terminal', '或在终端运行')} <span>Node.js 22.12+</span>
        </h3>
        <CopyCode value={INSTALL} />
      </div>
    </section>
  )
}

export function Home({
  board,
  error,
  fontsReady,
}: {
  board?: Board
  error: boolean
  fontsReady: boolean
}) {
  const t = useText()
  const [data, setData] = useState<Episode[]>()
  const [failed, fail] = useState(false)
  const track = board?.tracks.find((tr) => tr.id === 'stream')
  useEffect(() => {
    let active = true
    if (track)
      loadTrack(track)
        .then((episodes) => {
          if (active) setData(episodes)
        })
        .catch(() => {
          if (active) fail(true)
        })
    return () => {
      active = false
    }
  }, [track])
  const pair = controllers.flatMap(
    (name) =>
      data?.filter(
        (e) => e.settings.task === 'tracking' && e.settings.seed === SEED && e.agent.name === name,
      ) ?? [],
  )
  const unavailable = error || failed || !!(board && !track) || !!(data && pair.length !== 2)
  return (
    <>
      <section className="home-hero">
        <div className="hero-content">
          <div className="hero-tag">
            <span aria-hidden="true" />
            The arena for real-time computer-use agents.
          </div>
          <h1>
            {t('Can your agent', '你的 Agent，')}
            <br />
            <em>{t('keep up?', '跟得上吗？')}</em>
          </h1>
          <p>
            {t(
              'DiveBench helps developers and researchers test computer-use agents in real time. See why a click missed, how long a pop-up blocked progress and whether the agent followed a changed instruction.',
              'DiveBench 为电脑操控 Agent 开发者和研究者提供实时评测。目标在移动，弹窗突然出现，用户随时改口。逐帧回看 Agent 点偏了多少、慢在哪一步、有没有执行旧指令。',
            )}
          </p>
          <div className="hero-actions actions">
            <a className="btn primary" href="#/arena">
              <Play fill="currentColor" />
              {t('Open arena', '进入竞技场')}
            </a>
            <PromptButton />
          </div>
          <a href="#/desktop" className="desktop-start link">
            <Monitor size={16} />
            {t('Test Skydive or another desktop agent', '测试 Skydive 或其他桌面 Agent')}
            <ArrowRight size={15} />
          </a>
        </div>
        <div className="hero-demo">
          {fontsReady && pair.length === 2 ? (
            <Duel pair={pair} />
          ) : (
            <div className="demo-deck demo-pending" role="status">
              <div className="demo-strip">
                <span>
                  <i />
                  {t('Recorded duel', '对战实录')}
                </span>
                <span>
                  {t('Seed ', '种子 ')}
                  {SEED}
                </span>
              </div>
              <img
                width="960"
                height="540"
                src="./poster.webp"
                fetchPriority="high"
                alt={t('Two controllers aiming at a moving target', '两个控制器瞄准一个移动目标')}
              />
              <div className="demo-controls">
                {unavailable
                  ? t(
                      'Replay unavailable. The local arena is ready.',
                      '暂时无法加载实录，仍可使用本地竞技场。',
                    )
                  : t('Loading recorded duel…', '正在加载对战实录…')}
              </div>
            </div>
          )}
        </div>
      </section>
      {data && !unavailable && <Finding sample={data} />}
      {fontsReady && data && !unavailable && <Scenes sample={data} />}
      {data && board?.tracks.some((track) => track.id === 'realtime') && !unavailable && (
        <CaseStudies />
      )}
      <GetStarted />
    </>
  )
}
