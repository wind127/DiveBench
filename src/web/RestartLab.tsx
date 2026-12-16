import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CheckCircle, Download, LoaderCircle, PlayCircle } from 'lucide-react'
import { ROUTE_MS } from '../core/course'
import { handoff } from '../core/interrupt'
import { MODELS } from '../core/menuStudy'
import { type Episode, identical } from '../core/record'
import { cancellation, reduceRestart, type RestartStudy, STEER_MS } from '../core/restart'
import { VERSION } from '../core/spec'
import { fetchEvidence } from './data'
import { ChangeMode, StudyTabs, Timeline } from './Intervention'
import { PlaybackView } from './Playback'
import { fmtMs, Heading, REPO, useText, Warning } from './ui'
import './restart.css'

type Dataset = { study: RestartStudy; trials: Map<string, Episode[]> }
async function readStudy(): Promise<Dataset> {
  const response = await fetch('./data/restart/index.json', { cache: 'no-cache' })
  if (!response.ok) throw new Error('Study unavailable')
  const study = (await response.json()) as RestartStudy
  if (
    study.protocol !== VERSION ||
    !identical(
      MODELS,
      study.points.map((p) => p.model),
    ) ||
    study.seeds.length !== 12
  )
    throw new Error('Unknown restart study plan')
  const trials = new Map<string, Episode[]>()
  await Promise.all(
    study.points.map(async (p) => {
      const episodes = await fetchEvidence('restart/' + p.model.key + '.json', p.sha256)
      if (!identical(p, { ...reduceRestart(episodes, p.model, study.seeds), sha256: p.sha256 }))
        throw new Error('Restart summary could not be reproduced')
      trials.set(p.model.key, episodes)
    }),
  )
  return { study, trials }
}

const pp = (n: number) => (n > 0 ? '+' : '') + Number((100 * n).toFixed(1))

export function RestartLab({ params }: { params: URLSearchParams }) {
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
        {t(
          'The model intervention experiment could not be verified.',
          '模型改派实验数据未能通过核验。',
        )}
      </Warning>
    )
  if (!data)
    return (
      <p className="muted">
        <LoaderCircle className="spin" />
        {t('Verifying model responses…', '正在核验模型响应…')}
      </p>
    )
  const { study, trials } = data
  const point = study.points.find((p) => p.model.key === key) ?? study.points[1]!
  const seed = study.seeds.includes(chosen) ? chosen : study.seeds[0]!
  const change = (modelKey: string, nextSeed = seed) => {
    replay(false)
    setKey(modelKey)
    setChosen(nextSeed)
    window.history.replaceState(null, '', '#/lab/restart?model=' + modelKey + '&seed=' + nextSeed)
  }
  const episodes = point.policies.map((g) =>
    trials
      .get(point.model.key)!
      .find((ep) => ep.settings.seed === seed && ep.agent.name === g.name)!,
  )
  const samples = episodes.map(handoff)
  const first = samples[0]!
  const total = study.seeds.length * MODELS.length * 2
  const names = [t('Finish', '等原请求返回'), t('Restart', '取消后重试')]
  return (
    <>
      <Heading
        title={t('Instruction changes', '改派实验室')}
        sub={t(
          'Should the agent cancel a pending request when the user changes their mind?',
          '用户临时改口时，Agent 应该取消正在处理的请求吗？',
        )}
      >
        <StudyTabs active="interrupt" />
      </Heading>
      <ChangeMode models />
      <div className="filters menu-tools restart-tools">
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
        <span className="proof-ok">
          <CheckCircle size={15} />
          {total} {t('verified trials', '次试验已核验')}
        </span>
      </div>
      <div className="menu-pair restart-pair">
        {point.policies.map((g, i) => (
          <section className={'panel menu-sample series-' + i} key={g.name}>
            <div className="section-title">
              <h2>
                <i />
                {names[i]}
              </h2>
              <span>
                {t('Task success', '整题完成')} · {g.completed}/{g.count}
              </span>
            </div>
            <dl>
              <div>
                <dt>{t('First click correct', '首次点击正确')}</dt>
                <dd>
                  {g.current}/{g.count}
                </dd>
              </div>
              <div>
                <dt>{t('Answered in time', '及时响应')}</dt>
                <dd>
                  {g.answered}/{g.count}
                </dd>
              </div>
              <div>
                <dt>{t('Response p50', '响应中位数')}</dt>
                <dd>{fmtMs(g.responseP50)}</dd>
              </div>
            </dl>
            <div className="restart-outcomes">
              <div className="result-bar" aria-hidden="true">
                {[g.current, g.previous, g.other, g.missing].map((n, j) =>
                  n > 0 ? <i key={j} className={'outcome-' + j} style={{ flexGrow: n }} /> : null,
                )}
              </div>
              <div className="result-key">
                {[
                  t('New team', '新团队'),
                  t('Old team', '旧团队'),
                  t('Other', '其他位置'),
                  t('No click', '未点击'),
                ].map((name, j) => (
                  <span key={name}>
                    <i className={'outcome-' + j} />
                    {name} <b>{[g.current, g.previous, g.other, g.missing][j]}</b>
                  </span>
                ))}
              </div>
              <p>
                {g.inFlight}/{g.count} {t('changes during decision one', '次在首次决策中改派')} ·{' '}
                {g.calls} {t('calls', '次调用')} · {g.restarts}{' '}
                {t('cancelled on changes', '次因改派取消')}
              </p>
            </div>
          </section>
        ))}
      </div>
      <section className="panel menu-difference">
        <span>{t('First-click accuracy change', '首次点击正确率变化')}</span>
        <strong>
          {pp(point.difference)} {t('pp', '个百分点')}
        </strong>
        {point.ci95 && (
          <span>
            {t('95% paired interval', '95% 配对区间')} [{point.ci95.map(pp).join(', ')}]
          </span>
        )}
        <span>
          {t('Restart minus Finish', '重试减等待')} · {point.model.name}
        </span>
      </section>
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
          <span>
            <i className="turn-abort" />
            {t('Cancelled', '取消请求')}
          </span>
          <span>{t('Time from start (ms)', '开局后时间（毫秒）')}</span>
        </div>
        {samples.map((s, i) => (
          <Timeline
            key={s.name}
            lane={i}
            sample={s}
            label={names[i]}
            end={ROUTE_MS}
            restarts={episodes[i]!.calls.filter(
              (c) => cancellation(c) && c.capturedAt < (s.clickMs ?? ROUTE_MS),
            ).map((c) => c.capturedAt)}
          />
        ))}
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
            initialAt={Math.max(...samples.map((s) => s.clickMs ?? s.at))}
          />
        </div>
      )}
      <section className="panel lab-method">
        <div className="section-title">
          <h2>{t('Experimental setup', '实验条件')}</h2>
          <a href={'./data/restart/' + point.model.key + '.json'} className="link" download>
            <Download size={16} />
            {point.model.name} {t('traces', '轨迹')}
          </a>
        </div>
        <p>
          {t('A scripted operator requests a new destination at ', '脚本在开局后 ')}
          {STEER_MS} ms
          {t(
            '. Only the first click between the actual change and the 3 s switch counts for first-click accuracy. Missing clicks stay in the denominator. Response p50 includes only correct answers within that window.',
            ' 请求改派。只看实际改派后、3 秒自动切换前的首次点击。未点击也计入分母。响应中位数只统计窗口内点对的试验。',
          )}
        </p>
        <p>
          {t(
            'Both controllers observe the visible instruction during inference. Finish accepts the old reply. Restart discards it on a text change and asks the model again at the next camera turn. The counts cover all changes across the task. Cancellation can leave work running on the local server.',
            '两个控制器在推理时持续读取可见指令。等待策略沿用原请求的回复。重试策略在文字更新时丢弃原请求，在下一轮采集后重新询问模型。取消次数覆盖全程改派，服务器可能仍在计算。',
          )}
        </p>
        <div className="actions">
          <a href="./data/restart/index.json" className="link" download>
            {t('Study data', '实验数据')}
            <Download size={15} />
          </a>
          <a className="link" href="#/leaderboard/realtime">
            {t('Real-time leaderboard', '实时榜单')}
            <ArrowRight size={15} />
          </a>
          <a className="link" href={REPO + '/blob/main/docs/REDIRECT-STUDY.md'}>
            {t('Study protocol', '实验方案')}
            <ArrowRight size={15} />
          </a>
        </div>
      </section>
    </>
  )
}
