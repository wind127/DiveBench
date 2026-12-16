import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, CheckCircle, Download, LoaderCircle, PlayCircle, X } from 'lucide-react'
import {
  handoff,
  type Handoff,
  type InterruptStudy,
  OFFSETS,
  READERS,
  reduceInterrupt,
} from '../core/interrupt'
import { type Episode, identical } from '../core/record'
import { VERSION } from '../core/spec'
import { fetchEvidence } from './data'
import { PlaybackView } from './Playback'
import { AgentMark, fmtMs, Heading, REPO, useText, Warning } from './ui'

export function StudyTabs({ active }: { active: 'latency' | 'interrupt' | 'menu' | 'conditions' }) {
  const t = useText()
  return (
    <div className="segments study-tabs" role="group" aria-label={t('Experiments', '实验')}>
      <a href="#/lab" aria-current={active === 'latency' ? 'page' : undefined}>
        {t('Input delay', '输入延迟')}
      </a>
      <a href="#/lab/interrupt" aria-current={active === 'interrupt' ? 'page' : undefined}>
        {t('Instruction changes', '实时改派')}
      </a>
      <a href="#/lab/conditions" aria-current={active === 'conditions' ? 'page' : undefined}>
        {t('Model settings', '模型设置')}
      </a>
      <a href="#/lab/menu" aria-current={active === 'menu' ? 'page' : undefined}>
        {t('Menu clicks', '菜单点击')}
      </a>
    </div>
  )
}

const cohorts = ['interrupt', 'interrupt-repeat'] as const
type Dataset = { study: InterruptStudy; trials: Map<number, Episode[]>; folder: string }
async function readStudy(folder: (typeof cohorts)[number]): Promise<Dataset> {
  const response = await fetch('./data/' + folder + '/index.json', { cache: 'no-cache' })
  if (!response.ok) throw new Error('Study unavailable')
  const study = (await response.json()) as InterruptStudy
  if (
    study.protocol !== VERSION ||
    !identical(
      OFFSETS,
      study.points.map((p) => p.offset),
    ) ||
    !study.seeds.length
  )
    throw new Error('Unknown study plan')
  const trials = new Map<number, Episode[]>()
  await Promise.all(
    study.points.map(async (p) => {
      const episodes = await fetchEvidence(folder + '/' + p.offset + '.json', p.sha256)
      if (!identical(p, { ...reduceInterrupt(episodes, p.offset, study.seeds), sha256: p.sha256 }))
        throw new Error('Mismatched intervention summary')
      trials.set(p.offset, episodes)
    }),
  )
  return { study, trials, folder }
}

async function readBoth() {
  const [original, repeat] = await Promise.all([readStudy(cohorts[0]), readStudy(cohorts[1])])
  if (!identical(original.study.seeds, repeat.study.seeds)) throw new Error('Seed mismatch')
  return [original, repeat] as const
}

export function ChangeMode({ models = false }: { models?: boolean }) {
  const t = useText()
  return (
    <nav className="segments change-mode" aria-label={t('Change experiment', '改派实验类型')}>
      <a href="#/lab/interrupt" aria-current={!models ? 'page' : undefined}>
        {t('Scripted controllers', '脚本控制器')}
      </a>
      <a href="#/lab/restart" aria-current={models ? 'page' : undefined}>
        {t('Vision models', '视觉模型')}
      </a>
    </nav>
  )
}

export function Timeline({
  sample,
  end,
  lane,
  label,
  restarts = [],
}: {
  sample: Handoff
  end: number
  lane: number
  label?: string
  restarts?: number[]
}) {
  const t = useText()
  const at = (ms: number) => ({ left: (100 * ms) / end + '%' })
  const correct = sample.result === 'current'
  const outcome = {
    current: t('New team', '新团队'),
    previous: t('Old team', '旧团队'),
    other: t('Other click', '点错位置'),
    none: t('No click', '未点击'),
  }[sample.result]
  return (
    <div className={'turn-line series-' + lane}>
      <div className="turn-title">
        <AgentMark name={sample.name} lane={lane} size={28} />
        <b>{label ?? sample.name}</b>
        <span className={correct ? 'updated' : 'outdated'}>{outcome}</span>
      </div>
      <div className="turn-detail">
        <div className="turn-clock" aria-hidden="true">
          <div className="turn-axis" />
          <i className="turn-command" style={at(sample.at)} />
          {sample.frames.map((ms) => (
            <i
              key={ms}
              className={'turn-frame' + (sample.frameMs === ms ? ' selected' : '')}
              style={at(ms)}
            />
          ))}
          {restarts.map((ms) => (
            <i key={ms} className="turn-abort" style={at(ms)} />
          ))}
          {sample.clickMs !== null && (
            <span
              className={'turn-click ' + (correct ? 'updated' : 'outdated')}
              style={at(sample.clickMs)}
            >
              {correct ? <Check size={13} strokeWidth={3} /> : <X size={13} strokeWidth={3} />}
            </span>
          )}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <span key={f} className="turn-time" style={at(f * end)}>
              {f * end}
            </span>
          ))}
        </div>
        <p>
          {t('Change', '改派')} <b>{fmtMs(sample.at)}</b> · {t('Selected frame', '采用画面')}{' '}
          <b>{fmtMs(sample.frameMs)}</b> · {t('First click', '首次点击')}{' '}
          <b>{fmtMs(sample.clickMs)}</b>
        </p>
      </div>
      <div className="turn-response">
        <span>{t('Time to correct click', '改派到点对')}</span>
        <b>{fmtMs(sample.responseMs)}</b>
      </div>
    </div>
  )
}
export function Intervention({ params }: { params: URLSearchParams }) {
  const t = useText()
  const [data, setData] = useState<readonly [Dataset, Dataset]>()
  const [round, setRound] = useState<0 | 1>(params.get('run') === '2' ? 1 : 0)
  const [error, setError] = useState(false)
  const [requested, setRequested] = useState(Number(params.get('offset') ?? 120))
  const [chosen, setChosen] = useState(Number(params.get('seed')))
  const [show, replay] = useState(false)
  const detail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    readBoth()
      .then((result) => {
        if (alive) setData(result)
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
        {t(
          'The instruction change experiment could not be verified.',
          '改派实验数据未能通过核验。',
        )}
      </Warning>
    )
  if (!data)
    return (
      <p className="muted">
        <LoaderCircle className="spin" />
        {t('Verifying intervention traces…', '正在核验改派记录…')}
      </p>
    )
  const { study, trials, folder } = data[round]
  const point = study.points.find((p) => p.offset === requested) ?? study.points[1]!
  const seed = study.seeds.includes(chosen) ? chosen : study.seeds[0]!
  const other = data[round === 0 ? 1 : 0].study.points.find((p) => p.offset === point.offset)!
  const change = (offset: number, nextSeed = seed, nextRound = round) => {
    setRound(nextRound)
    replay(false)
    setChosen(nextSeed)
    setRequested(offset)
    window.history.replaceState(
      null,
      '',
      '#/lab/interrupt?offset=' + offset + '&seed=' + nextSeed + (nextRound ? '&run=2' : ''),
    )
  }
  const episodes = READERS.map((name) =>
    trials.get(point.offset)!.find((ep) => ep.settings.seed === seed && ep.agent.name === name)!,
  )
  const samples = episodes.map(handoff)
  const end =
    Math.ceil(
      Math.max(...samples.flatMap((s) => [s.at, s.clickMs ?? 0, ...s.frames])) / 200 + 0.15,
    ) * 200
  const first = samples[0]!
  const fmt = (n: number) => (n > 0 ? '+' : '') + Number((100 * n).toFixed(1))
  const total = study.seeds.length * READERS.length * study.points.length
  return (
    <>
      <Heading
        title={t('Instruction changes', '改派实验室')}
        sub={t(
          'Can an agent act on a new instruction before its first click?',
          'Agent 正在做决定时，能赶在第一次点击前改派吗？',
        )}
      >
        <StudyTabs active="interrupt" />
      </Heading>
      <div className="change-tools">
        <ChangeMode />
        <select
          className="control"
          aria-label={t('Collection', '实验批次')}
          value={round}
          onChange={(e) => change(point.offset, seed, e.target.value === '1' ? 1 : 0)}
        >
          <option value={0}>
            {t('Original run', '首次实验')} · {total}
          </option>
          <option value={1}>
            {t('Repeat run', '重复实验')} · {total}
          </option>
        </select>
      </div>
      <div className="lab-layout shift-study">
        <section className="panel lab-graph">
          <div className="section-title">
            <h2>{t('Correct first click after a change', '改派后首次点击正确次数')}</h2>
            <span className="proof-ok">
              <CheckCircle size={15} />
              {t('Verified', '已核验')}
            </span>
          </div>
          <div className="legend">
            {READERS.map((name, i) => (
              <span key={name}>
                <i className={'series-' + i} />
                {name}
              </span>
            ))}
          </div>
          <div
            className="shift-chart"
            role="group"
            aria-label={t('Requested change time', '计划改派时间')}
          >
            {study.points.map((p) => (
              <button
                key={p.offset}
                aria-pressed={p.offset === point.offset}
                onClick={() => change(p.offset)}
              >
                <b>{p.offset} ms</b>
                {p.readers.map((r, i) => (
                  <span key={r.name} className={'shift-series series-' + i}>
                    <span className="sr">{r.name}</span>
                    <span className="shift-bar">
                      {study.seeds.map((s, j) => (
                        <i key={s} className={j < r.current ? 'lit' : ''} />
                      ))}
                    </span>
                    <strong>
                      {r.current}/{r.count}
                    </strong>
                  </span>
                ))}
              </button>
            ))}
          </div>
          <p className="lab-caption">
            {t(
              'Select a requested change time, measured from task start. Each filled segment represents a correct first click. Actual arrival times vary with host scheduling.',
              '选择开局到计划改派的时间。每个实色格表示一次改派后的首次点击正确。主机调度会影响指令实际送达时间。',
            )}
          </p>
        </section>
        <section className="panel lab-detail">
          <div className="section-title">
            <h2>{point.offset} ms</h2>
            <span>
              {study.seeds.length * 2} {t('trials', '次试验')}
            </span>
          </div>
          {point.readers.map((r, i) => (
            <div className="policy" key={r.name}>
              <div>
                <AgentMark name={r.name} lane={i} size={30} />
                <b>{r.name}</b>
                <strong>{fmtMs(r.responseP50)}</strong>
              </div>
              <p>
                {t('Correct response p50', '正确响应中位数')} · {r.answered}/{r.count}{' '}
                {t('answered', '已响应')}
              </p>
              <p>
                {r.previous} {t('old-team clicks', '次先点旧团队')} · {r.inFlight}/{r.count}{' '}
                {t('in flight', '决策中改派')}
              </p>
            </div>
          ))}
          <p className="lab-caption">
            {t('First-click gap, latest minus first', '首次点击正确率差，最新帧减首帧')}{' '}
            <strong>
              {fmt(point.difference)} {t('pp', '个百分点')}
            </strong>
            {point.ci95 && (
              <>
                <br />
                {t('95% interval', '95% 区间')} [{point.ci95.map(fmt).join(', ')}]
              </>
            )}
            <br />
            {round ? t('Original run', '首次实验') : t('Repeat run', '重复实验')} ·{' '}
            {other.readers.map((r) => r.current + '/' + r.count).join(' → ')}
          </p>
        </section>
      </div>
      <section className="panel turn-panel">
        <div className="section-title">
          <h2>
            {first.from}
            <ArrowRight size={18} />
            {first.to}
          </h2>
          <div className="actions">
            <select
              className="control"
              aria-label={t('Replay seed', '回放种子')}
              value={seed}
              onChange={(e) => change(point.offset, Number(e.target.value))}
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
        <div className="turn-legend">
          <span>
            <i className="turn-frame" />
            {t('Captured', '画面采集')}
          </span>
          <span>
            <i className="turn-frame selected" />
            {t('Selected', '决策采用')}
          </span>
          <span>
            <i className="turn-command" />
            {t('Instruction changed', '指令更改')}
          </span>
          <span>{t('Time from start (ms)', '开局后时间（毫秒）')}</span>
        </div>
        {samples.map((s, i) => (
          <Timeline key={s.name} lane={i} sample={s} end={end} />
        ))}
      </section>
      {show && (
        <div ref={detail} className="lab-replay">
          <div className="section-title">
            <h2>
              {READERS.join(' vs ')} · {t('Seed ', '种子 ')}
              {seed}
            </h2>
            <span className="proof-ok">
              <CheckCircle size={16} />
              {t('Verified from inputs', '已按操作复算')}
            </span>
          </div>
          <PlaybackView
            episodes={episodes}
            initialAt={Math.max(...samples.map((s) => s.clickMs ?? s.at))}
          />
        </div>
      )}
      <section className="panel lab-method">
        <div className="section-title">
          <h2>{t('Experimental setup', '实验条件')}</h2>
          <a href={'./data/' + folder + '/' + point.offset + '.json'} className="link" download>
            <Download size={16} />
            {point.offset} ms {t('traces', '的轨迹')}
          </a>
        </div>
        <p>
          {total}{' '}
          {t(
            'unranked wall-clock trials. A scripted operator changes the destination once. Both controllers receive consecutive screenshots over WebSocket and wait 240 ms after the first frame arrives. One uses that frame and the other uses the most recent available frame.',
            '次真实计时测试，单独展示。脚本代替操作员改派一次。两个控制器通过 WebSocket 接收连续截图，从收到首帧起等待 240 毫秒。一个使用首帧，另一个使用等待结束时的最新画面。',
          )}
        </p>
        <p>
          {t(
            'First-click accuracy counts every scheduled run. The response clock starts at the actual change and stops at the first correct click before the next scheduled switch at 3 s. “In flight” means the change arrived during the first decision. The interval resamples paired seeds.',
            '首次点击正确率以全部试验为分母。响应从实际改派开始，到 3 秒自动换队前首次点对为止。决策中改派是指新指令在首轮决策开始后、返回前到达。区间按种子配对重抽样。',
          )}
        </p>
        <p>
          {t(
            'The second run uses the same seeds. At 200 ms, the latest-frame controller answered correctly on the first click for 3 of 6 original trials and none of the repeats. A newer capture can still be in transit when the controller commits to its action.',
            '两轮使用相同种子。计划在 200 毫秒时改派，最新帧控制器第一轮首次点对 3/6 次，第二轮是 0/6。决定动作时，较新的画面可能仍在传输中。',
          )}
        </p>
        <div className="actions">
          <a href={'./data/' + folder + '/index.json'} className="link" download>
            {t('Study data', '实验数据')}
            <Download size={15} />
          </a>
          <a className="link" href="#/leaderboard/stream">
            {t('Full streaming suite', '完整流式评测')}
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
