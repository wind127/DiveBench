import { useState } from 'react'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  CircleDot,
  CircleX,
  Download,
  Radio,
  Trophy,
  Zap,
} from 'lucide-react'
import { isInterruption, quantile, sumCost } from '../core/metrics'
import { type Episode } from '../core/record'
import { type LogEntry } from '../core/spec'
import type { Lane } from './Stage'
import { visibleName } from './cursors'
import { fmtMs, money, percent, reasonLabel, seconds, useText } from './ui'
import { download } from './data'

export function LivePanel({ lanes, results }: { lanes: Lane[]; results?: Episode[] }) {
  const t = useText()
  const names = lanes.map((l) => l.agent.name)
  const stats = lanes.map(({ t: trial, calls, agent }, i) => {
    const times = trial.cues.flatMap((c) => (c.response === null ? [] : [c.response]))
    const changes = trial.cues.filter(isInterruption)
    const interrupts = changes.flatMap((c) => (c.response === null ? [] : [c.response]))
    const expected = results?.[i]?.metrics.interruptionCount ?? changes.length
    const cost = sumCost(
      calls.map((d) => d.usage),
      !!calls.length || agent.kind === 'vision',
    )
    return {
      agent,
      progress: trial.progress + '/' + trial.needed,
      hit: trial.progress / trial.needed,
      attempts: trial.attempts,
      accuracy: trial.attempts ? percent(trial.correct / trial.attempts) : '—',
      response: fmtMs(quantile(times, 0.5)),
      interruption: fmtMs(quantile(interrupts, 0.5)),
      observed: expected ? interrupts.length + '/' + expected : '—',
      duration: seconds(trial.now),
      speed: trial.now ? ((trial.correct * 1000) / trial.now).toFixed(2) : '—',
      cost: money(cost.usd),
      score: results?.[i]?.metrics.score.toFixed(1) ?? '—',
      state: trial.reason ? reasonLabel(trial.reason, t) : t('Running', '运行中'),
    }
  })
  const row = (name: string, key: keyof (typeof stats)[number]) => (
    <tr key={name}>
      <th scope="row">{name}</th>
      {stats.map((s, i) => (
        <td key={i}>{String(s[key])}</td>
      ))}
    </tr>
  )
  const winner =
    results?.length === 2
      ? results[0]!.metrics.score === results[1]!.metrics.score
        ? t('Draw', '平局')
        : results[0]!.metrics.score > results[1]!.metrics.score
          ? results[0]!.agent.name
          : results[1]!.agent.name
      : undefined
  return (
    <aside className="panel live-panel">
      <div className="section-title">
        <h2>{results ? t('Match result', '比赛结果') : t('Live metrics', '实时指标')}</h2>
        {winner ? (
          <span className="winner">
            <Trophy size={15} />
            {winner}
          </span>
        ) : (
          <Activity size={19} />
        )}
      </div>
      <table className="metric-table">
        <thead>
          <tr>
            <th scope="col">{t('Metric', '指标')}</th>
            {stats.map((s, i) => (
              <th key={i} scope="col" aria-label={s.agent.name} className={'lane' + i}>
                <span className="agent-column" title={s.agent.name}>
                  <i />
                  {visibleName(s.agent.name, names)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t('Progress', '进度')}</th>
            {stats.map((s, i) => (
              <td key={i}>
                {s.progress}
                <span className={'mini-meter lane' + i}>
                  <i style={{ width: s.hit * 100 + '%' }} />
                </span>
              </td>
            ))}
          </tr>
          {results && row(t('Score', '得分'), 'score')}
          {row(t('Accuracy', '准确率'), 'accuracy')}
          {row(t('Attempts', '尝试次数'), 'attempts')}
          {row(t('Response p50', '响应中位数'), 'response')}
          {row(t('Actions / s', '有效操作/秒'), 'speed')}
          {row(t('Interrupt p50', '中断响应'), 'interruption')}
          {row(t('Handled', '已处理中断'), 'observed')}
          {row(t('Elapsed', '耗时'), 'duration')}
          {row(t('API cost', 'API 成本'), 'cost')}
          {row(t('Status', '状态'), 'state')}
        </tbody>
      </table>
    </aside>
  )
}

export function Events({
  lanes,
  results,
  seek,
}: {
  lanes: Lane[]
  results?: Episode[]
  seek?: (at: number) => void
}) {
  const t = useText()
  const [filter, setFilter] = useState('all')
  const [more, setMore] = useState(false)
  const events = lanes
    .flatMap(({ t: trial, agent }, lane) =>
      trial.log
        .filter((e) => e.kind !== 'move' && (filter === 'all' || e.kind === filter))
        .map((e, i) => ({ ...e, lane, name: agent.name, id: lane + '-' + i })),
    )
    .sort((a, b) => b.at - a.at)
  const icon = (kind: LogEntry['kind']) => {
    const Icon = {
      cue: Radio,
      change: Zap,
      hit: CheckCircle2,
      miss: CircleX,
      finish: CircleDot,
      move: ArrowRight,
    }[kind]
    return <Icon size={16} className={'event-icon ' + kind} />
  }
  return (
    <section className="panel events">
      <div className="section-title">
        <h2>
          <Activity size={19} />
          {t('Event stream', '事件记录')}
        </h2>
        <div className="actions">
          <select
            className="small-select"
            aria-label={t('Filter events', '事件筛选')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">{t('All events', '全部事件')}</option>
            <option value="hit">{t('Hits', '正确')}</option>
            <option value="miss">{t('Misses', '失误')}</option>
            <option value="change">{t('Interrupts', '中断')}</option>
          </select>
          {results && (
            <button className="btn compact" onClick={() => download(results)}>
              <Download size={15} />
              {t('Export JSON', '导出 JSON')}
            </button>
          )}
        </div>
      </div>
      <div className="event-list">
        {!events.length ? (
          <p className="muted">{t('No matching events at this time.', '当前时刻没有匹配事件。')}</p>
        ) : (
          events.slice(0, more ? events.length : 8).map((e) => (
            <button
              key={e.id}
              className={'event lane' + e.lane}
              onClick={() => seek?.(e.at)}
              disabled={!seek}
            >
              <span className="event-time">{seconds(e.at)}</span>
              <strong>
                <i />
                {e.name}
              </strong>
              <span>
                {icon(e.kind)}
                {e.kind === 'finish'
                  ? reasonLabel(
                      e.message.replaceAll(' ', '_') as NonNullable<Lane['t']['reason']>,
                      t,
                    )
                  : e.message}
              </span>
              <span className="xy">{e.point ? '(' + e.point.x + ', ' + e.point.y + ')' : ''}</span>
            </button>
          ))
        )}
      </div>
      {events.length > 8 && (
        <button className="link" onClick={() => setMore((m) => !m)}>
          {more
            ? t('Show fewer', '收起')
            : t('Show all ' + events.length + ' events', '展开全部 ' + events.length + ' 条事件')}
        </button>
      )}
    </section>
  )
}
