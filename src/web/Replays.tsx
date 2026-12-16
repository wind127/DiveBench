import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  History,
  LoaderCircle,
  PlayCircle,
  Trophy,
} from 'lucide-react'
import { TASKS } from '../core/spec'
import { type Episode, type Collection } from '../core/record'
import { ImportEvidence } from './ImportEvidence'
import { type Board, type Race, group, loadTrack } from './data'
import { Heading, REPO, reasonLabel, seconds, taskIcon, taskLabel, useText, Warning } from './ui'
import { trackName } from './Board'
import { PlaybackView } from './Playback'
import { initialTime } from './links'

export function Replays({
  board,
  boardError,
  history,
  id,
  match,
  params,
  imported,
  setImported,
}: {
  board?: Board
  boardError: boolean
  history: Race[]
  id?: string
  match?: string
  params: URLSearchParams
  imported: Collection
  setImported: (eps: Collection) => void
}) {
  const t = useText()
  const source = id || (history.length || !board ? 'local' : board.tracks[0]!.id)
  const examples = source === 'examples'
  const published = !['local', 'import', 'examples'].includes(source)
  const track = published ? board?.tracks.find((c) => c.id === source) : undefined
  const notice = examples ? (
    <p className="pilot-note">
      {t(
        'These are self-reported integration runs by the Codex session that built DiveBench. Different seeds and recording methods. Excluded from ranking.',
        '这是开发 DiveBench 的同一 Codex 会话在联调时自行记录的操作。两次使用不同种子和接入方式，成绩不参与排名。',
      )}{' '}
      <a className="link" href={REPO + '/blob/main/docs/PILOT.md'}>
        {t('Setup and limitations', '联调说明与限制')}
        <ArrowRight size={15} />
      </a>
    </p>
  ) : null
  const [state, setState] = useState<{ id: string; data: Episode[] } | null>(null)
  const [error, setError] = useState('')
  const [limit, setLimit] = useState(16)
  const agent = params.get('agent') ?? '',
    task = params.get('task') ?? '',
    outcome = params.get('outcome') ?? ''
  const other = !examples && agent && params.get('with') !== agent ? (params.get('with') ?? '') : ''
  const filterQuery = new URLSearchParams(params)
  filterQuery.delete('at')
  if (examples) filterQuery.delete('with')
  const href = (path = '', query = filterQuery) =>
    '#/replays/' + source + path + (query.size ? '?' + query.toString() : '')
  const update = (key: string, value: string) => {
    const q = new URLSearchParams(filterQuery)
    if (key === 'agent') q.delete('with')
    if (value) q.set(key, value)
    else q.delete(key)
    window.location.hash = href('', q)
    setLimit(16)
  }
  useEffect(() => {
    let mounted = true
    setError('')
    setLimit(16)
    const pending = examples
      ? import('./pilotData').then((m) => m.pilotExamples())
      : track
        ? loadTrack(track)
        : null
    if (pending)
      pending
        .then((data) => {
          if (mounted) setState({ id: source, data })
        })
        .catch(() => {
          if (mounted)
            setError(
              t(
                'Unable to reproduce this track. Check your connection or download the source traces.',
                '无法复算该组数据，请检查网络或下载原始轨迹。',
              ),
            )
        })
    return () => {
      mounted = false
    }
  }, [source, track])
  const episodes =
    source === 'import'
      ? imported.episodes
      : source === 'local'
        ? history.flatMap((r) => r.episodes)
        : state?.id === source
          ? state.data
          : []
  const loading =
    (!board && !boardError && published) || !!((track || examples) && state?.id !== source)
  const unavailable = published && !track && !loading
  const names = [...new Set(episodes.map((e) => e.agent.name))]
  const matches = useMemo(() => {
    const include = (ep: Episode) =>
      (!agent || ep.agent.name === agent) &&
      (!task || ep.settings.task === task) &&
      (!outcome || (outcome === 'success') === ep.metrics.success)
    if (source === 'local') return history.filter((row) => row.episodes.some(include))
    const kind = source === 'import' ? 'import' : 'public'
    if (!other) return group(episodes.filter(include), kind, source)
    const left = episodes.filter(include)
    const right = episodes.filter((e) => e.agent.name === other)
    return group([...left, ...right], kind, source).filter(
      (r) =>
        r.episodes.length === 2 &&
        r.episodes[0]!.agent.name === agent &&
        r.episodes[1]!.agent.name === other,
    )
  }, [source, episodes, agent, task, outcome, history, other])
  const selected = matches.find((r) => r.id === match)
  if (match && selected) {
    const first = selected.episodes[0]!
    return (
      <>
        <a className="link back" href={href()}>
          <ArrowLeft size={16} />
          {t('All replays', '全部回放')}
        </a>
        <Heading
          title={taskLabel(first.settings.task, t)}
          sub={
            selected.episodes.map((e) => e.agent.name).join('   vs   ') +
            '  ·  ' +
            t('Seed ', '种子 ') +
            first.settings.seed
          }
        >
          <a
            className="btn"
            href={
              examples && first.agent.kind === 'desktop'
                ? '#/desktop?seed=' + first.settings.seed + '&pace=extended'
                : '#/arena?task=' + first.settings.task
            }
          >
            {examples && first.agent.kind === 'desktop'
              ? t('Try this suite', '体验同组任务')
              : t('Open arena', '前往竞技场')}
            <ArrowRight />
          </a>
        </Heading>
        {notice}
        <PlaybackView
          key={source + match + agent + task + outcome + other + initialTime(params)}
          episodes={selected.episodes}
          initialAt={initialTime(params)}
          shareable={selected.source === 'public'}
        />
      </>
    )
  }
  return (
    <>
      <Heading
        title={t('Replays', '轨迹回放')}
        sub={t(
          'Step through a run and see exactly where an action landed.',
          '逐步查看一次评测，定位每个动作发生的时间和位置。',
        )}
      >
        <ImportEvidence
          fail={setError}
          accept={(eps) => {
            setImported(eps)
            window.location.hash = '#/replays/import'
            setLimit(16)
          }}
        />
        {source === 'import' && !!imported.episodes.length && (
          <a className="btn" href="#/leaderboard/import">
            <Trophy />
            {t('Compare scores', '比较成绩')}
          </a>
        )}
        <a href="#/arena" className="btn primary">
          {t('New match', '新建比赛')}
          <ArrowRight />
        </a>
      </Heading>
      <div className="filters">
        <div className="segments track-tabs">
          <a href="#/replays/local" aria-current={source === 'local' ? 'page' : undefined}>
            {t('My runs', '我的记录')}
          </a>
          {board?.tracks.map((item) => (
            <a
              key={item.id}
              href={'#/replays/' + item.id}
              aria-current={item.id === source ? 'page' : undefined}
            >
              {trackName(item, t)}
            </a>
          ))}
          <a href="#/replays/examples" aria-current={examples ? 'page' : undefined}>
            {t('Agent pilots', 'Agent 联调')}
          </a>
          {!!imported.episodes.length && (
            <a href="#/replays/import" aria-current={source === 'import' ? 'page' : undefined}>
              {t('Imported', '已导入')}
            </a>
          )}
        </div>
        <div className="actions">
          <select
            className="control"
            aria-label={t('Agent', '选手')}
            value={agent}
            onChange={(e) => update('agent', e.target.value)}
          >
            <option value="">{t('All agents', '全部选手')}</option>
            {names.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          {agent && names.length > 1 && source !== 'local' && !examples && (
            <select
              className="control"
              aria-label={t('Compare with', '对手')}
              value={other}
              onChange={(e) => update('with', e.target.value)}
            >
              <option value="">{t('Compare with…', '选择对手…')}</option>
              {names
                .filter((n) => n !== agent)
                .map((n) => (
                  <option key={n}>{n}</option>
                ))}
            </select>
          )}
          <select
            className="control"
            aria-label={t('Task filter', '任务类型')}
            value={task}
            onChange={(e) => update('task', e.target.value)}
          >
            <option value="">{t('All tasks', '全部任务')}</option>
            {TASKS.map((k) => (
              <option key={k} value={k}>
                {taskLabel(k, t)}
              </option>
            ))}
          </select>
          <select
            className="control"
            aria-label={t('Outcome', '结果')}
            value={outcome}
            onChange={(e) => update('outcome', e.target.value)}
          >
            <option value="">{t('All results', '全部结果')}</option>
            <option value="success">{t('Success', '成功')}</option>
            <option value="other">{t('Incomplete', '未完成')}</option>
          </select>
        </div>
      </div>
      {notice}
      {unavailable && (
        <Warning>
          {t(
            'This track is unavailable. You can still import a run or view the agent pilots.',
            '该赛道暂时不可用。你仍然可以导入记录，或查看 Agent 联调回放。',
          )}
        </Warning>
      )}
      {error && <Warning>{error}</Warning>}
      {!unavailable && !error && match && !selected && !loading && (
        <Warning>{t('This replay is no longer available.', '这条回放已不可用。')}</Warning>
      )}
      <section className="panel replay-list">
        {loading && !error ? (
          <div className="empty">
            <LoaderCircle className="spin" />
            <p>{t('Replaying and verifying the dataset…', '正在重放并复算数据…')}</p>
          </div>
        ) : !matches.length ? (
          <div className="empty">
            <History />
            <h2>{t('No matching runs', '没有匹配的记录')}</h2>
            <p>
              {t(
                'Start a match, switch tracks or import a JSON file.',
                '开始一场比赛、切换赛道或导入 JSON 文件。',
              )}
            </p>
            <a href="#/arena" className="link">
              {t('Open arena', '前往竞技场')}
              <ArrowRight size={16} />
            </a>
          </div>
        ) : (
          <>
            <div className="section-title">
              <h2>
                {matches.length} {t('replays', '条回放')}
              </h2>
              {(track || examples) && (
                <span className="proof-ok">
                  <CheckCircle size={15} />
                  {t('Verified from inputs', '已按操作复算')}
                </span>
              )}
              {source === 'local' && (
                <span className="subtle">{t('Stored in this browser', '保存在本浏览器')}</span>
              )}
            </div>
            {matches.slice(0, limit).map((r) => {
              const first = r.episodes[0]!,
                Icon = taskIcon[first.settings.task]
              return (
                <a className="replay-row" key={r.id} href={href('/' + r.id)}>
                  <span className="task-name">
                    <Icon size={19} />
                    <span>
                      <b>{taskLabel(first.settings.task, t)}</b>
                      <small>
                        {t('Seed', '种子')} {first.settings.seed}
                        {r.date ? ' · ' + new Date(r.date).toLocaleDateString() : ''}
                      </small>
                    </span>
                  </span>
                  <span className="row-agents">
                    {r.episodes.map((e) => e.agent.name).join('  vs  ')}
                  </span>
                  <span>{seconds(Math.max(...r.episodes.map((e) => e.metrics.durationMs)))}</span>
                  <span>
                    {r.episodes.length > 1 ? (
                      r.episodes.map((e) => e.metrics.score.toFixed(1)).join(' / ')
                    ) : (
                      <span className={first.metrics.success ? 'success' : 'muted'}>
                        {reasonLabel(first.metrics.reason, t)}
                      </span>
                    )}
                  </span>
                  <PlayCircle size={21} />
                </a>
              )
            })}
            {limit < matches.length && (
              <button className="link load-more" onClick={() => setLimit((n) => n + 20)}>
                {t('Load more', '更多回放')}
              </button>
            )}
          </>
        )}
      </section>
      <p className="footnote">
        {t(
          'Local history keeps up to 60 matches. Select several compatible JSON exports together to compare scores. Imported files stay in memory.',
          '本地最多保存 60 场。可同时选择多份条件一致的 JSON 文件来比较成绩。导入文件仅保存在当前页面内存中。',
        )}
      </p>
    </>
  )
}
