import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CheckCircle, Download, LoaderCircle, PlayCircle } from 'lucide-react'
import { DELAYS, type Study, type DelayPoint, POLICIES, reduceDelay } from '../core/latency'
import { type Episode, identical } from '../core/record'
import { VERSION } from '../core/spec'
import { fetchEvidence } from './data'
import { PlaybackView } from './Playback'
import { StudyTabs } from './Intervention'
import { AgentMark, Heading, percent, REPO, useText, Warning } from './ui'

type Metric = 'hitRate' | 'completion' | 'accuracy'
const maxDelay = DELAYS.at(-1)!
const x = (delay: number) => (100 * delay) / maxDelay

function Curve({
  points,
  metric,
  selected,
  pick,
}: {
  points: DelayPoint[]
  metric: Metric
  selected: number
  pick: (ms: number) => void
}) {
  const t = useText()
  return (
    <div className="plot-wrap">
      <div className="curve" role="group" aria-label={t('Compare delays', '对比延迟')}>
        {[0, 0.25, 0.5, 0.75, 1].map((y) => (
          <span key={y} className="lab-line" style={{ bottom: 100 * y + '%' }}>
            <span>{percent(y)}</span>
          </span>
        ))}
        {[0, 200, 400, 600, 800].map((ms) => (
          <span key={ms} className="lab-grid" style={{ left: x(ms) + '%' }}>
            <span>{ms}</span>
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {[1, 0].map((i) => (
            <polyline
              key={i}
              className={'series series-' + i}
              vectorEffect="non-scaling-stroke"
              points={points
                .map((p) => x(p.delayMs) + ',' + (100 - 100 * p.policies[i]![metric]))
                .join(' ')}
            />
          ))}
        </svg>
        <div className="lab-guide" style={{ left: x(selected) + '%' }} />
        {points.map(({ delayMs, policies }, i) => {
          const mid = x(delayMs)
          const start = i ? (x(points[i - 1]!.delayMs) + mid) / 2 : -2
          const end = i < points.length - 1 ? (x(points[i + 1]!.delayMs) + mid) / 2 : 102
          const label =
            delayMs + ' ms · ' + policies.map((p) => p.name + ' ' + percent(p[metric])).join(' · ')
          return (
            <button
              key={delayMs}
              onClick={() => pick(delayMs)}
              aria-pressed={delayMs === selected}
              title={label}
              aria-label={label}
              style={{ left: start + '%', width: end - start + '%' }}
            >
              {policies.map((p, lane) => (
                <i
                  key={lane}
                  className={'series-' + lane}
                  style={{
                    left: (100 * (mid - start)) / (end - start) + '%',
                    bottom: p[metric] * 100 + '%',
                  }}
                />
              ))}
            </button>
          )
        })}
      </div>
      <p className="subtle">{t('Added input delay (ms)', '附加输入延迟（毫秒）')}</p>
    </div>
  )
}
export function Lab({ params }: { params: URLSearchParams }) {
  const t = useText()
  const [study, setStudy] = useState<Study | null>(null)
  const [delay, setDelay] = useState(() => {
    const v = Number(params.get('delay') ?? 200)
    return DELAYS.includes(v) ? v : 200
  })
  const [metric, choose] = useState<Metric>('hitRate')
  const [seed, setSeed] = useState(Number(params.get('seed')))
  const [error, setError] = useState(false)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'ready'>('idle')
  const [matched, setMatched] = useState<Episode[]>([])
  const detail = useRef<HTMLDivElement>(null)
  const token = useRef(0)
  useEffect(() => {
    const control = new AbortController()
    const load = async () => {
      const res = await fetch('./data/latency/index.json', {
        signal: control.signal,
        cache: 'no-cache',
      })
      if (!res.ok) throw new Error()
      const data = (await res.json()) as Study
      if (
        data.protocol !== VERSION ||
        !identical(
          data.points.map((p) => p.delayMs),
          DELAYS,
        ) ||
        !data.seeds.length
      )
        throw new Error()
      if (!control.signal.aborted) {
        setStudy(data)
        setSeed((v) => (data.seeds.includes(v) ? v : data.seeds[0]!))
      }
    }
    load().catch(() => {
      if (!control.signal.aborted) setError(true)
    })
    return () => {
      control.abort()
      token.current++
    }
  }, [])
  useEffect(() => {
    if (status === 'ready') detail.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [status])
  if (error)
    return (
      <Warning>{t('The latency study could not be loaded.', '延迟实验数据加载失败。')}</Warning>
    )
  if (!study)
    return (
      <p className="muted">
        <LoaderCircle className="spin" />
        {t('Loading study…', '正在加载实验数据…')}
      </p>
    )
  const point = study.points.find((p) => p.delayMs === delay)!
  const change = (ms: number, nextSeed = seed) => {
    token.current++
    setDelay(ms)
    setSeed(nextSeed)
    setStatus('idle')
    setMatched([])
    window.history.replaceState(null, '', '#/lab?delay=' + ms + '&seed=' + nextSeed)
  }
  const file = 'latency/' + delay + '.json'
  const inspect = async () => {
    const key = ++token.current
    setStatus('loading')
    try {
      const episodes = await fetchEvidence(file, point.sha256)
      if (!identical({ ...reduceDelay(episodes, delay, study.seeds), sha256: point.sha256 }, point))
        throw new Error()
      if (token.current !== key) return
      setMatched(
        POLICIES.map((name) =>
          episodes.find((e) => e.agent.name === name && e.settings.seed === seed)!,
        ),
      )
      setStatus('ready')
    } catch {
      if (token.current === key) setStatus('error')
    }
  }
  const options: [Metric, string][] = [
    ['hitRate', t('Targets hit', '目标命中率')],
    ['completion', t('Completed runs', '任务完成率')],
    ['accuracy', t('Click accuracy', '点击准确率')],
  ]
  const pp = (n: number) => (n > 0 ? '+' : '') + Number((100 * n).toFixed(1))
  const pair = point.paired
  return (
    <>
      <Heading
        title={t('Latency lab', '延迟实验室')}
        sub={t(
          'What happens when the target keeps moving after an agent decides?',
          'Agent 做出决策后，目标仍在移动。多大的延迟会让它点偏？',
        )}
      >
        <StudyTabs active="latency" />
      </Heading>
      <div className="lab-layout">
        <section className="panel lab-graph">
          <div className="section-title">
            <h2>{t('Moving targets', '动态点击')}</h2>
            <div className="segments">
              {options.map(([key, label]) => (
                <button key={key} onClick={() => choose(key)} aria-pressed={metric === key}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="legend">
            <span>
              <i className="series-0" />
              Vector · {t('Predicts motion', '预测运动')}
            </span>
            <span>
              <i className="series-1" />
              Pixel · {t('Uses current position', '使用当前坐标')}
            </span>
          </div>
          <Curve points={study.points} metric={metric} selected={delay} pick={change} />
          <p className="lab-caption">
            {metric === 'hitRate'
              ? t(
                  'Fraction of the five targets hit per run, averaged over seeds.',
                  '每次任务五个目标，按种子平均命中比例。',
                )
              : metric === 'completion'
                ? t(
                    'Fraction of runs in which all five waves were cleared.',
                    '五轮全部命中的任务占比。',
                  )
                : t(
                    'Correct clicks divided by all attempted clicks.',
                    '正确点击数除以所有尝试点击数。',
                  )}{' '}
            {t('Select any point to inspect its trials.', '选择图上的点即可检查对应的实验。')}
          </p>
        </section>
        <section className="panel lab-detail">
          <div className="section-title">
            <h2>{delay} ms</h2>
            <span>
              {study.seeds.length} {t('seeds', '个种子')}
            </span>
          </div>
          {point.policies.map((p, i) => (
            <div className="policy" key={p.name}>
              <div>
                <AgentMark name={p.name} lane={i} size={32} />
                <b>{p.name}</b>
                <strong>{percent(p[metric])}</strong>
              </div>
              <p>
                {p.correct}/{p.targets} {t('targets', '个目标')} · {p.completed}/{p.count}{' '}
                {t('completed', '次完成')}
              </p>
            </div>
          ))}
          <p className="lab-caption">
            {t('Paired gap in targets hit', '目标命中率的配对差值')}{' '}
            <strong>
              {pp(pair.difference)} {t('pp', '个百分点')}
            </strong>
            {pair.ci95 && (
              <>
                <br />
                {t('95% confidence interval', '95% 置信区间')} [{pair.ci95.map(pp).join(', ')}]
              </>
            )}
          </p>
          <div className="lab-tools">
            <select
              className="control"
              value={seed}
              onChange={(e) => change(delay, Number(e.target.value))}
              aria-label={t('Replay seed', '回放种子')}
            >
              {study.seeds.map((s) => (
                <option key={s} value={s}>
                  {t('Seed ', '种子 ')}
                  {s}
                </option>
              ))}
            </select>
            <button
              className="btn compact primary"
              disabled={status === 'loading'}
              onClick={inspect}
            >
              {status === 'loading' ? <LoaderCircle className="spin" /> : <PlayCircle />}
              {t('Inspect pair', '对比回放')}
            </button>
          </div>
          {status === 'error' && (
            <Warning>{t('Could not verify this point.', '此实验条件未能通过复算。')}</Warning>
          )}
        </section>
      </div>
      {status === 'ready' && (
        <div ref={detail} className="lab-replay">
          <div className="section-title">
            <h2>Vector vs Pixel · {delay} ms</h2>
            <span className="proof-ok">
              <CheckCircle size={16} />
              {t('Verified from inputs', '已按操作复算')}
            </span>
          </div>
          <PlaybackView key={delay + '-' + seed} episodes={matched} />
        </div>
      )}
      <section className="panel lab-method">
        <div className="section-title">
          <h2>{t('Experimental setup', '实验条件')}</h2>
          <a className="link" href={'./data/' + file} download>
            <Download size={16} />
            {delay} ms {t('traces', '的轨迹')}
          </a>
        </div>
        <p>
          {study.seeds.length * study.points.length * 2}{' '}
          {t(
            'trials. Two screenshot policies act on identical targets under a virtual clock. Both know the configured delay. Vector estimates velocity from successive frames for delays of 80 ms and up. Pixel clicks the center in its most recent frame.',
            '次试验。两种截图策略在模拟时钟中面对完全相同的目标，均已知延迟设定。延迟不低于 80 毫秒时，Vector 连续取两帧估计速度，Pixel 始终点击最近一帧的目标中心。',
          )}
        </p>
        <p>
          {t(
            'The gap is Vector minus Pixel in percentage points, with a paired bootstrap over seeds. These policies isolate the effects of input delay. See the leaderboard for timed model results.',
            '差值为 Vector 减去 Pixel 的目标命中率，单位为百分点。置信区间按种子配对重抽样。此实验专门考察输入延迟，模型实时测试见排行榜。',
          )}
        </p>
        <div className="actions">
          <a className="link" href="./data/latency/index.json" download>
            {t('Study data', '实验数据')}
            <Download size={15} />
          </a>
          <a className="link" href="#/arena">
            {t('Try the arena', '进入竞技场')}
            <ArrowRight size={15} />
          </a>
          <a className="link" href="#/leaderboard/stream">
            {t('First vs latest frame', '首帧与最新帧对照')}
            <ArrowRight size={15} />
          </a>
          <a className="link" href="#/leaderboard/realtime">
            {t('Live model results', '模型实时成绩')}
            <ArrowRight size={15} />
          </a>
          <a className="link" href={REPO + '/blob/main/docs/RESULTS.md'}>
            {t('Evaluation report', '评测报告')}
            <ArrowRight size={15} />
          </a>
        </div>
      </section>
    </>
  )
}
