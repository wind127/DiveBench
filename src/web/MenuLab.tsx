import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  CheckCircle,
  Download,
  LoaderCircle,
  MousePointer2,
  PlayCircle,
} from 'lucide-react'
import { MASK, MASK_ID } from '../agents/mask'
import { decisions, inspectFrames } from '../core/decisions'
import { Trial } from '../core/engine'
import { clickLocations, type MenuStudy, MODELS, reduceMenu } from '../core/menuStudy'
import { type Episode, identical } from '../core/record'
import { HEIGHT, VERSION, WIDTH } from '../core/spec'
import { drawScreen } from '../render/screen'
import { circle, segment } from '../render/draw'
import { fetchEvidence } from './data'
import { StudyTabs } from './Intervention'
import { PlaybackView } from './Playback'
import { Heading, REPO, useText, Warning } from './ui'

type Dataset = { study: MenuStudy; trials: Map<string, Episode[]> }
async function readStudy(): Promise<Dataset> {
  const response = await fetch('./data/menu/index.json', { cache: 'no-cache' })
  if (!response.ok) throw new Error('Study unavailable')
  const study = (await response.json()) as MenuStudy
  if (
    study.protocol !== VERSION ||
    !identical(
      MODELS,
      study.points.map((p) => p.model),
    ) ||
    study.seeds.length !== 12
  )
    throw new Error('Unknown menu study plan')
  const trials = new Map<string, Episode[]>()
  await Promise.all(
    study.points.map(async (p) => {
      const episodes = await fetchEvidence('menu/' + p.model.key + '.json', p.sha256)
      if (!identical(p, { ...reduceMenu(episodes, p.model, study.seeds), sha256: p.sha256 }))
        throw new Error('Menu summary could not be reproduced')
      trials.set(p.model.key, episodes)
    }),
  )
  return { study, trials }
}

function FirstClick({ ep }: { ep: Episode }) {
  const t = useText()
  const canvas = useRef<HTMLCanvasElement>(null)
  const row = useMemo(
    () => decisions(ep).find((r) => r.firstEvent >= 0 && r.call.actions[0]?.type === 'click'),
    [ep],
  )
  const frame = useMemo(
    () => (row ? inspectFrames(ep, row).captured : new Trial(ep.settings)),
    [row, ep],
  )
  const p = row?.points[0]
  const hit = row?.outcome === 'hit'
  const masked = ep.agent.view === MASK_ID
  const result = !p
    ? t('No click', '未点击')
    : hit
      ? t('Correct', '正确')
      : p.y < 56
        ? t('Read-only banner', '只读指令栏')
        : t('Miss', '未命中')
  useLayoutEffect(() => {
    const c = canvas.current!.getContext('2d')!
    drawScreen(c, frame)
    if (masked) {
      c.fillStyle = MASK.fill
      c.fillRect(MASK.x, MASK.y, MASK.width, MASK.height)
    }
    if (!p) return
    const color = hit ? '#017651' : '#c81740'
    circle(c, p.x, p.y, 23, color + '41', 'white', 8)
    circle(c, p.x, p.y, 23, undefined, color, 4)
    for (const [ink, w] of [
      ['white', 8],
      [color, 4],
    ] as const) {
      segment(c, p.x - 11, p.y, p.x + 11, p.y, ink, w)
      segment(c, p.x, p.y - 11, p.x, p.y + 11, ink, w)
    }
  }, [frame, p, masked, hit])
  return (
    <figure className="first-click">
      <canvas
        ref={canvas}
        width={WIDTH}
        height={HEIGHT}
        role="img"
        aria-label={frame.instruction + ' ' + result}
      />
      <figcaption>
        <span className={hit ? 'correct' : 'miss'}>
          <MousePointer2 size={15} />
          {t('First click', '首次点击')} · {result}
        </span>
        <span>
          {t('This run', '本轮')} · {ep.metrics.correct}/3 {t('steps', '步')}
        </span>
      </figcaption>
    </figure>
  )
}

const pp = (n: number) => (n > 0 ? '+' : '') + Number((100 * n).toFixed(1))

export function MenuLab({ params }: { params: URLSearchParams }) {
  const t = useText()
  const [data, setData] = useState<Dataset>()
  const [error, setError] = useState(false)
  const [key, setKey] = useState(params.get('model') ?? 'venus')
  const [chosen, setChosen] = useState(Number(params.get('seed')))
  const [show, replay] = useState(false)
  const detail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    readStudy()
      .then((value) => {
        if (alive) setData(value)
      })
      .catch(() => {
        if (alive) setError(true)
      })
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    if (show) detail.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [show])
  if (error)
    return (
      <Warning>
        {t('The menu experiment could not be verified.', '菜单实验数据未能通过核验。')}
      </Warning>
    )
  if (!data)
    return (
      <p className="muted">
        <LoaderCircle className="spin" />
        {t('Verifying menu traces…', '正在核验菜单实验记录…')}
      </p>
    )
  const { study, trials } = data
  const point = study.points.find((p) => p.model.key === key) ?? study.points[1]!
  const seed = study.seeds.includes(chosen) ? chosen : study.seeds[0]!
  const change = (modelKey: string, nextSeed = seed) => {
    replay(false)
    setKey(modelKey)
    setChosen(nextSeed)
    window.history.replaceState(null, '', '#/lab/menu?model=' + modelKey + '&seed=' + nextSeed)
  }
  const episodes = point.conditions.map((g) =>
    trials
      .get(point.model.key)!
      .find((ep) => ep.settings.seed === seed && ep.agent.name === g.name)!,
  )
  const interval = point.completion.ci95
  const total = study.seeds.length * MODELS.length * 2
  return (
    <>
      <Heading
        title={t('Menu clicks', '菜单点击实验')}
        sub={t(
          'Do agents click the requested label in the instruction or in the menu?',
          '指令和菜单中出现相同文字时，Agent 会点哪里？',
        )}
      >
        <StudyTabs active="menu" />
      </Heading>
      <div className="filters menu-tools">
        <div className="segments" role="group" aria-label={t('Vision model', '视觉模型')}>
          {MODELS.map((m) => (
            <button
              key={m.key}
              onClick={() => change(m.key)}
              aria-pressed={m.key === point.model.key}
            >
              {m.name}
            </button>
          ))}
        </div>
        <div className="actions">
          <select
            className="control"
            aria-label={t('Replay seed', '回放种子')}
            value={seed}
            onChange={(e) => change(point.model.key, Number(e.target.value))}
          >
            {study.seeds.map((s) => (
              <option key={s} value={s}>
                {t('Seed ', '种子 ')}
                {s}
              </option>
            ))}
          </select>
          <button
            className="btn primary compact"
            onClick={() =>
              show ? detail.current?.scrollIntoView({ block: 'start' }) : replay(true)
            }
          >
            <PlayCircle />
            {t('Inspect pair', '对比回放')}
          </button>
        </div>
      </div>
      <div className="menu-pair">
        {point.conditions.map((g, i) => (
          <section className={'panel menu-sample series-' + i} key={g.name}>
            <div className="section-title">
              <h2>
                <i />
                {g.masked
                  ? t('Instruction pixels hidden', '隐藏指令文字像素')
                  : t('Original screenshot', '原始截图')}
              </h2>
              <span className="subtle">
                {g.count} {t('trials', '次试验')}
              </span>
            </div>
            <dl>
              {[
                [t('Menus completed', '完整通过'), g.completed + '/' + g.count],
                [t('Correct root opened', '打开正确菜单'), g.opened + '/' + g.count],
                [t('Clicks in banner', '点在指令栏'), g.header + '/' + g.clicks],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <FirstClick ep={episodes[i]!} />
          </section>
        ))}
      </div>
      <section className="panel menu-difference">
        <span>
          <CheckCircle size={17} />
          {t('Paired completion gap', '配对完成率差')}
        </span>
        <strong>
          {pp(point.completion.difference)} {t('pp', '个百分点')}
        </strong>
        {interval && (
          <span>
            {t('95% interval', '95% 区间')} [{interval.map(pp).join(', ')}]
          </span>
        )}
        <span>
          {t('Masked minus original', '隐藏指令文字组减原图组')} · {point.model.name}
        </span>
      </section>
      {show && (
        <div ref={detail} className="lab-replay">
          <div className="section-title">
            <h2>
              {point.model.name} · {t('Seed ', '种子 ')}
              {seed}
            </h2>
            <span className="proof-ok">
              <CheckCircle size={16} />
              {t('Verified from inputs', '已按操作复算')}
            </span>
          </div>
          <PlaybackView
            episodes={episodes}
            initialAt={Math.max(...episodes.map((e) => clickLocations(e)[0]?.at ?? 0))}
          />
        </div>
      )}
      <section className="panel lab-method">
        <div className="section-title">
          <h2>{t('Experimental setup', '实验条件')}</h2>
          <a href={'./data/menu/' + point.model.key + '.json'} className="link" download>
            <Download size={16} />
            {t('Model traces', '本模型轨迹')}
          </a>
        </div>
        <p>
          {total}{' '}
          {t(
            'wall-time trials on 12 new seeds per model. Both conditions receive the same text instruction, model settings, 9 s limit and clickable area. One also sees a copy of the instruction on the screen. The other hides only those duplicate pixels before encoding.',
            '次真实计时测试，每个模型使用 12 个新种子。两组的文字提示、模型配置、9 秒时限和可点击区域一致。原图组还能从截图中看到同一份指令，另一组只在编码前遮住重复的指令文字。',
          )}
        </p>
        <p>
          {t(
            'Counts pool all seeds for this model. Banner clicks use every click as the denominator. The pictures reconstruct the selected seed at the observation behind the first click. The cross marks where that click landed. Timing and score are verified separately from this visual reconstruction.',
            '上方数据汇总当前模型的所有种子，指令栏点击数以全部点击为分母。图中重建所选种子首次点击依据的画面，十字标记为实际落点。时间和得分根据事件记录独立核验。',
          )}
        </p>
        <div className="actions">
          <a className="link" href="./data/menu/index.json" download>
            {t('Study data', '实验数据')}
            <Download size={15} />
          </a>
          <a className="link" href={REPO + '/blob/main/docs/MENU-STUDY.md'}>
            {t('Study protocol', '实验方案')}
            <ArrowRight size={15} />
          </a>
          <a className="link" href="#/leaderboard/realtime">
            {t('Full model comparison', '完整模型对比')}
            <ArrowRight size={15} />
          </a>
        </div>
      </section>
    </>
  )
}
