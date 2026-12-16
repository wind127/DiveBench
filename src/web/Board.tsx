import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  Info,
  LoaderCircle,
  PlayCircle,
  ShieldCheck,
  Trophy,
} from 'lucide-react'
import { csvReport } from '../core/csv'
import { SUITE } from '../core/suites'
import { type AgentInfo, type Task } from '../core/spec'
import { rank, paired, type Episode, type Collection } from '../core/record'
import { ImportEvidence } from './ImportEvidence'
import { ResponseTiming } from './ResponseTiming'
import type { Summary } from '../core/metrics'
import { type Board, download, loadTrack, saveFile, type Track } from './data'
import {
  agentKind,
  AgentMark,
  fmtMs,
  Heading,
  money,
  percent,
  REPO,
  seconds,
  taskIcon,
  taskLabel,
  type Translate,
  useText,
  Warning,
} from './ui'

export function trackName(item: Track, t: Translate) {
  if (item.env.clock === 'virtual') return t('Reference agents', '基线 Agent')
  if (item.id === 'stream') return t('Live frames', '流式画面')
  if (item.id === 'json') return t('JSON only', '仅 JSON')
  return item.pace === 'extended' ? t('Extended', '延长时限') : t('Real time', '实时评测')
}
function Status({ error }: { error: boolean }) {
  const t = useText()
  return error ? (
    <Warning>
      {t(
        'The board is unavailable. Local matches still work.',
        '暂时无法加载榜单，仍可进行本地比赛。',
      )}{' '}
      <a className="link" href={REPO + '/tree/main/public/data'}>
        GitHub
      </a>
    </Warning>
  ) : (
    <p className="muted">
      <LoaderCircle className="spin" size={18} /> {t('Loading results…', '正在加载结果…')}
    </p>
  )
}

type Key =
  | 'score'
  | 'completion'
  | 'accuracy'
  | 'responseP50'
  | 'completionP50'
  | 'interruptP50'
  | 'actionsPerSecond'
const columns: [Key, string, string, (n: number) => string][] = [
  ['score', 'Score', '得分', (v) => v.toFixed(1)],
  ['completion', 'Completed', '完成率', percent],
  ['accuracy', 'Accuracy', '准确率', percent],
  ['responseP50', 'Response', '响应延迟', fmtMs],
  ['completionP50', 'Finish time', '完成用时', seconds],
  ['interruptP50', 'Interrupt', '中断响应', fmtMs],
  ['actionsPerSecond', 'Actions/s', '操作/秒', (n) => n.toFixed(2)],
]
type Row = {
  agent: AgentInfo
  summary: Summary
  rank: number
  ci?: readonly [number, number] | null
}
function ResultsTable({
  track,
  compact = false,
  task,
  selected,
  choose,
}: {
  track: Track
  compact?: boolean
  task?: Task
  selected?: string
  choose?: (name: string) => void
}) {
  const t = useText()
  const [order, sort] = useState<{ key: Key; asc: boolean }>({ key: 'score', asc: false })
  const byScore: Row[] = track.rows
    .map((row) => ({
      agent: row.agent,
      summary: task ? row.tasks.find((r) => r.task === task)! : row.summary,
      rank: 0,
      ci: task ? row.tasks.find((r) => r.task === task)!.ci95 : row.ci95,
    }))
    .sort(
      (a, b) => b.summary.score - a.summary.score || b.summary.completion - a.summary.completion,
    )
  byScore.forEach((r) => {
    r.rank = byScore.findIndex((s) => s.summary.score === r.summary.score) + 1
  })
  const rows = [...byScore].sort((a, b) => {
    const x = a.summary[order.key],
      y = b.summary[order.key]
    return x === null ? (y === null ? 0 : 1) : y === null ? -1 : (x - y) * (order.asc ? 1 : -1)
  })
  const cells = compact ? columns.slice(0, 6) : columns
  return (
    <div className="table-scroll">
      <table className={'results-table ' + (compact ? 'compact-table' : '')}>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">{t('Agent', '选手')}</th>
            {cells.map(([key, en, zh]) => (
              <th
                key={key}
                scope="col"
                aria-sort={order.key === key ? (order.asc ? 'ascending' : 'descending') : undefined}
              >
                <button
                  onClick={() =>
                    sort({ key, asc: order.key === key ? !order.asc : key.endsWith('P50') })
                  }
                >
                  {t(en, zh)}
                  {order.key === key ? (
                    order.asc ? (
                      <ArrowUp size={13} />
                    ) : (
                      <ArrowDown size={13} />
                    )
                  ) : null}
                </button>
              </th>
            ))}
            <th scope="col">{t('API cost', 'API 成本')}</th>
            <th scope="col">
              <span className="sr">{t('Details', '详情')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ agent, summary: m, rank, ci }) => (
            <tr key={agent.name} className={selected === agent.name ? 'chosen' : ''}>
              <td>{rank}</td>
              <th scope="row">
                <div className="agent-name">
                  <AgentMark name={agent.name} lane={(rank - 1) % 3} size={34} />
                  {compact ? (
                    <a href={'#/leaderboard/' + track.id + '/' + encodeURIComponent(agent.name)}>
                      {agent.name}
                    </a>
                  ) : (
                    <button onClick={() => choose?.(agent.name)}>
                      {agent.name}
                      <small>{agent.version}</small>
                    </button>
                  )}
                </div>
              </th>
              {cells.map(([key, , , format]) => (
                <td
                  key={key}
                  className={'col-' + key}
                  title={ci && key === 'score' ? '95% CI ' + ci[0] + '–' + ci[1] : undefined}
                >
                  {m[key] === null ? '—' : format(m[key])}
                  {key === 'completion' && !compact && (
                    <small>
                      {m.completed} / {m.count}
                    </small>
                  )}
                </td>
              ))}
              <td>{money(m.cost.usd)}</td>
              <td>
                {compact ? (
                  <a
                    className="icon"
                    href={'#/leaderboard/' + track.id + '/' + encodeURIComponent(agent.name)}
                    aria-label={t('Inspect ', '查看 ') + agent.name}
                  >
                    <ChevronRight />
                  </a>
                ) : (
                  <a
                    className="icon"
                    href={
                      '#/replays/' +
                      track.id +
                      '?agent=' +
                      encodeURIComponent(agent.name) +
                      (task ? '&task=' + task : '')
                    }
                    aria-label={t('Replays for ', '查看回放 ') + agent.name}
                  >
                    <PlayCircle />
                  </a>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function BoardPreview({ board, error }: { board?: Board; error: boolean }) {
  const t = useText()
  const first = board?.tracks[0]
  return (
    <section className="panel preview-board">
      <div className="section-title">
        <h2>
          <Trophy size={20} />
          {t('Leaderboard', '公开排行榜')}
        </h2>
        {first && (
          <span className="subtle">
            {trackName(first, t)} · {first.count} {t('trials', '项测试')}
          </span>
        )}
        <a className="link" href="#/leaderboard">
          {t('Full leaderboard', '完整榜单')} <ArrowRight size={16} />
        </a>
      </div>
      {first ? <ResultsTable track={first} compact /> : <Status error={error} />}
    </section>
  )
}

function Breakdown({ track, name, task }: { track: Track; name: string; task?: Task }) {
  const t = useText()
  const row = track.rows.find((r) => r.agent.name === name) ?? track.rows[0]!
  const sub = task ? row.tasks.find((item) => item.task === task) : undefined
  const m = sub ?? row.summary
  const ci = (sub ?? row).ci95
  const comparisons = useMemo(
    () =>
      track.rows
        .filter((r) => r !== row)
        .map((other) => ({
          name: other.agent.name,
          ...paired(sub ?? row, task ? other.tasks.find((item) => item.task === task)! : other),
        })),
    [track, row, task, sub],
  )
  const taskQuery = task ? '&task=' + task : ''
  const signed = (n: number) => (n > 0 ? '+' : '') + n.toFixed(2)
  const values = [
    [
      t('Response p50 / p95', '响应 p50 / p95'),
      fmtMs(m.responseP50) + ' / ' + fmtMs(m.responseP95),
    ],
    [t('Cues answered', '已响应提示'), m.responded + ' / ' + m.cueCount],
    [t('Interrupts handled', '已处理中断'), m.interrupted + ' / ' + m.interruptionCount],
    [t('Stale actions', '过时操作'), String(m.stale)],
    [
      t('Decision p50 / p95', '决策 p50 / p95'),
      fmtMs(m.decisionP50) + ' / ' + fmtMs(m.decisionP95),
    ],
    [t('Calls with actions', '返回动作的请求'), m.returned + ' / ' + m.callCount],
    ...(row.agent.kind === 'stream'
      ? [
          [t('Frames / turn', '每轮截图'), (m.frameCount / Math.max(1, m.callCount)).toFixed(1)],
          [t('Frame age at return p50', '返回时帧龄 p50'), fmtMs(m.frameAgeP50)],
        ]
      : []),
    [
      t('Timed out / agent errors', '超时 / Agent 异常'),
      (m.reasons.time_limit ?? 0) + ' / ' + (m.reasons.agent_error ?? 0),
    ],
    [
      t('Interrupt p50 / p95', '中断 p50 / p95'),
      fmtMs(m.interruptP50) + ' / ' + fmtMs(m.interruptP95),
    ],
    [
      t('Reported input / output tokens', '已报告的输入 / 输出词元'),
      m.cost.inputTokens.toLocaleString('en-US') +
        ' / ' +
        m.cost.outputTokens.toLocaleString('en-US'),
    ],
    [t('API cost / success', '每次成功 API 成本'), money(m.usdPerSuccess)],
    [t('Score · 95% CI', '得分 · 95% 区间'), ci ? ci.map((v) => v.toFixed(2)).join(' – ') : '—'],
  ]
  return (
    <section className="panel breakdown">
      <div className="section-title">
        <h2>{row.agent.name}</h2>
        <span className="subtle">
          {agentKind(row.agent, t)} · {task ? taskLabel(task, t) : t('All tasks', '全部任务')}
        </span>
        <a
          className="link"
          href={
            '#/replays/' + track.id + '?agent=' + encodeURIComponent(row.agent.name) + taskQuery
          }
        >
          {t('Inspect runs', '查看轨迹')} <ArrowRight size={16} />
        </a>
      </div>
      <div className="breakdown-body">
        <div>
          <h3>{t('Score by task', '分项得分')}</h3>
          {row.tasks.map((item) => {
            const Icon = taskIcon[item.task]
            return (
              <a
                className="task-bar"
                aria-current={task === item.task ? 'true' : undefined}
                key={item.task}
                href={
                  '#/replays/' +
                  track.id +
                  '?agent=' +
                  encodeURIComponent(row.agent.name) +
                  '&task=' +
                  item.task
                }
              >
                <span>
                  <Icon size={15} />
                  {taskLabel(item.task, t)}
                </span>
                <span className="bar">
                  <span style={{ width: item.score + '%' }} />
                </span>
                <strong>{item.score.toFixed(1)}</strong>
                <span className="subtle">
                  {item.completed}/{item.count}
                </span>
              </a>
            )
          })}
          {comparisons.length > 0 && (
            <div className="paired-deltas">
              <h3>{t('Paired score differences', '配对得分差')}</h3>
              {comparisons.map((c) => (
                <a
                  key={c.name}
                  href={
                    '#/replays/' +
                    track.id +
                    '?' +
                    new URLSearchParams({ agent: row.agent.name, with: c.name }) +
                    taskQuery
                  }
                >
                  <span>vs {c.name}</span>
                  <strong>{signed(c.difference)}</strong>
                  <span>{c.ci95 ? '[' + c.ci95.map(signed).join(', ') + ']' : '—'}</span>
                  <PlayCircle size={16} />
                </a>
              ))}
              <p>
                {task ? taskLabel(task, t) : t('All tasks', '全部任务')} ·{' '}
                {t(
                  'Selected agent minus opponent. Brackets show a 95% interval over seeds.',
                  '按所选 Agent 减去对手计算。方括号内为按种子重抽样的 95% 区间。',
                )}
              </p>
            </div>
          )}
        </div>
        <dl>
          {values.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      {track.env.surface !== 'desktop' && (
        <ResponseTiming key={row.agent.name + taskQuery} timing={(sub ?? row).timing} />
      )}
    </section>
  )
}
function privateTrack(episodes: Episode[]): Track | null {
  if (!episodes.length) return null
  try {
    const rows = rank(episodes)
    const first = episodes[0]!
    return {
      rows,
      id: 'import',
      file: '',
      sha256: '',
      collected: '',
      pace: first.settings.pace,
      env: first.env,
      seeds: [...new Set(episodes.map((e) => e.settings.seed))],
      count: episodes.length,
    }
  } catch {
    return null
  }
}
export function Leaderboard({
  board,
  error,
  id,
  initialName,
  imported,
  setImported,
}: {
  board?: Board
  error: boolean
  id?: string
  initialName?: string
  imported: Collection
  setImported: (eps: Collection) => void
}) {
  const t = useText()
  const local = id === 'import'
  const [issue, setIssue] = useState('')
  const own = useMemo(() => (local ? privateTrack(imported.episodes) : null), [imported, local])
  const track = local ? own : (board?.tracks.find((c) => c.id === id) ?? board?.tracks[0])
  const [task, setTask] = useState<Task | undefined>()
  const [agent, setAgent] = useState(initialName || '')
  const [verify, setVerify] = useState<'idle' | 'verifying' | 'ok' | 'error'>('idle')
  useEffect(() => {
    setTask(undefined)
    setAgent(initialName || '')
    setVerify('idle')
  }, [id, initialName])
  const upload = (
    <ImportEvidence
      fail={setIssue}
      accept={(eps) => {
        setAgent('')
        setTask(undefined)
        setImported(eps)
        window.location.hash = '#/leaderboard/import'
      }}
    />
  )
  if (!track && local)
    return (
      <>
        <Heading
          title={t('Local comparison', '本地对比')}
          sub={t(
            'Select one or more JSON exports. All checks run in your browser.',
            '选择一份或多份导出记录。所有校验均在浏览器内完成。',
          )}
        >
          {upload}
        </Heading>
        {issue && <Warning>{issue}</Warning>}
        {!!imported.episodes.length && (
          <Warning>
            {t(
              'These traces replay correctly but cannot be ranked together. Match settings, versions and task–seed pairs, omit duplicates and exclude manually edited or stopped runs.',
              '轨迹可回放，但不能合并排名。请核对环境、版本、任务与种子，排除重复、中途改令或人工停止的记录。',
            )}
          </Warning>
        )}
        <div className="actions">
          {!!imported.episodes.length && (
            <a className="link" href="#/replays/import">
              {t('Inspect traces', '查看轨迹')}
              <ArrowRight size={15} />
            </a>
          )}
          <a className="link" href="#/leaderboard">
            {t('Public leaderboard', '公开排行榜')}
            <ArrowRight size={15} />
          </a>
        </div>
      </>
    )
  if (!track) return <Status error={error} />
  const selected =
    track.rows.find((r) => r.agent.name === agent)?.agent.name ?? track.rows[0]!.agent.name
  const check = async (exportCsv = false) => {
    setIssue('')
    setVerify('verifying')
    try {
      const episodes = local ? imported.episodes : await loadTrack(track)
      if (exportCsv) {
        const subset = task ? episodes.filter((ep) => ep.settings.task === task) : episodes
        const text = csvReport(subset, local ? imported.suite : SUITE.parse(track.id)) + '\n'
        saveFile(
          new Blob([text], { type: 'text/csv;charset=utf-8' }),
          'divebench-' + track.id + '-' + (task ?? 'all') + '.csv',
        )
      }
      setVerify('ok')
    } catch {
      setVerify('error')
      if (exportCsv) setIssue(t('Could not export verified results.', '无法导出已核验的成绩。'))
    }
  }
  return (
    <>
      <Heading
        title={local ? t('Local comparison', '本地对比') : t('Leaderboard', '公开排行榜')}
        sub={t(
          'Compare agents on the same tasks, seeds and timing rules.',
          '在相同任务、随机种子和计时规则下比较各个 Agent。',
        )}
      >
        {upload}
        {local ? (
          <button
            className="btn primary"
            onClick={() => download(imported.episodes, 'comparison', imported.suite)}
          >
            <Download />
            {t('Export comparison', '导出对比记录')}
          </button>
        ) : (
          <>
            <a className="btn" href="./data/board.json" download>
              <Download />
              {t('Results', '汇总数据')}
            </a>
            <a
              className="btn primary"
              href={REPO + '/blob/main/CONTRIBUTING.md'}
              target="_blank"
              rel="noreferrer"
            >
              {t('Submit a run', '提交结果')}
              <ExternalLink />
            </a>
          </>
        )}
      </Heading>
      {issue && <Warning>{issue}</Warning>}
      <div className="filters">
        <div className="segments track-tabs">
          {board?.tracks.map((item) => (
            <a
              key={item.id}
              href={'#/leaderboard/' + item.id}
              aria-current={track.id === item.id ? 'page' : undefined}
            >
              {trackName(item, t)}
            </a>
          ))}
          {!!imported.episodes.length && (
            <a href="#/leaderboard/import" aria-current={local ? 'page' : undefined}>
              {t('Imported', '已导入')}
            </a>
          )}
        </div>
        <select
          className="control"
          aria-label={t('Filter by task', '按任务筛选')}
          value={task ?? ''}
          onChange={(e) => setTask((e.target.value as Task) || undefined)}
        >
          <option value="">{t('All tasks', '所有任务')}</option>
          {track.rows[0]!.tasks.map(({ task: k }) => (
            <option key={k} value={k}>
              {taskLabel(k, t)}
            </option>
          ))}
        </select>
      </div>
      {local ? (
        <p className="track-note">
          {t(
            'Scores verified from imported traces. This comparison stays in memory and is never submitted to the public leaderboard.',
            '已从导入的操作记录复算成绩。结果仅保存在当前页面内存中，不会提交公开榜单。',
          )}
        </p>
      ) : (
        <p className="track-note">
          {track.id === 'stream'
            ? t(
                'Two WebSocket agents wait 240 ms per turn. One uses the first frame, the other uses the latest available frame. Both use the same visual rules.',
                '两个 WebSocket Agent 每轮都等待 240 毫秒。一个使用首帧，一个使用最新可用帧，两者使用相同的视觉规则。',
              )
            : track.id === 'json'
              ? t(
                  'JSON output without an action schema. Invalid actions end a trial and count as failures.',
                  '仅限制 JSON 输出，不限定动作结构。动作格式无效会终止测试并计为失败。',
                )
              : track.id === 'extended'
                ? t(
                    'The same action schema as Real time, with five times the task duration and slower motion. The seeds match the first six in Real time.',
                    '与实时评测使用同一动作格式约束。时限延长至五倍，场景等比例放慢，使用实时组的前六个种子。',
                  )
                : track.id === 'realtime'
                  ? t(
                      'Local vision models with a constrained action schema. No artificial delay. The clock includes capture and inference.',
                      '本地视觉模型，统一约束动作格式。无额外延迟，计时包含截图与模型推理。',
                    )
                  : t(
                      'Screenshot-based rules, on a virtual clock with a fixed 200 ms input delay.',
                      '按截图操作的规则基线。模拟时钟，输入延迟固定为 200 毫秒。',
                    )}{' '}
          <a className="link" href={REPO + '/blob/main/docs/RESULTS.md'}>
            {t('Study details', '评测详情')}
          </a>
          {['realtime', 'extended', 'json'].includes(track.id) && (
            <>
              {' · '}
              <a
                className="link"
                href={
                  '#/lab/conditions?mode=' +
                  (track.id === 'extended' ? 'pace' : 'decoder') +
                  '&agent=' +
                  encodeURIComponent(selected) +
                  (task ? '&task=' + task : '')
                }
              >
                {t('Compare settings', '逐局比较设置')}
              </a>
            </>
          )}
        </p>
      )}
      <section className="panel leaderboard">
        <div className="board-meta">
          <span>
            <BadgeCheck size={17} />
            {track.env.clock === 'wall'
              ? t('Wall time', '真实时钟')
              : t('Virtual clock', '模拟时钟')}
          </span>
          <span>
            {track.seeds.length} {t('seeds', '个种子')}
          </span>
          <span>
            {task
              ? track.rows.reduce(
                  (n, r) => n + (r.tasks.find((g) => g.task === task)?.count ?? 0),
                  0,
                )
              : track.count}{' '}
            {t('trials', '项测试')}
          </span>
          <span>
            {track.env.delayMs} ms {t('added delay', '附加延迟')}
          </span>
          <span>{track.pace === 'extended' ? t('Extended', '延长') : t('Standard', '标准')}</span>
          <span>{local ? track.env.surface : track.collected}</span>
          <button
            className="link board-csv"
            disabled={verify === 'verifying'}
            onClick={() => void check(true)}
          >
            {verify === 'verifying' ? (
              <LoaderCircle size={15} className="spin" />
            ) : (
              <Download size={15} />
            )}
            {t('Export CSV', '导出 CSV')}
          </button>
        </div>
        <ResultsTable track={track} task={task} selected={selected} choose={setAgent} />
        <p className="footnote">
          <Info size={16} />
          {t(
            'Times are medians. Response uses the first correct action. Finish time includes successful runs only. The dash marks missing data.',
            '时间为中位数。响应计至首次正确动作，完成用时仅统计成功样本。横线表示无数据。',
          )}{' '}
          <a className="link" href="#/guide/scoring">
            {t('Method', '评分方法')}
          </a>
        </p>
      </section>
      <Breakdown track={track} name={selected} task={task} />
      {!local && (
        <section className="panel proof">
          <div className="section-title">
            <h2>
              <ShieldCheck size={19} />
              {t('Reproduce the board', '复算排行榜')}
            </h2>
            <div className="actions">
              <a className="btn compact" href={'./data/' + track.file} download>
                <Download />
                {t('Traces', '原始轨迹')}
              </a>
              <button
                className="btn compact"
                disabled={verify === 'verifying'}
                onClick={() => void check()}
              >
                {verify === 'verifying' ? (
                  <LoaderCircle className="spin" />
                ) : verify === 'ok' ? (
                  <CheckCircle2 />
                ) : (
                  <ShieldCheck />
                )}
                {verify === 'verifying'
                  ? t('Checking…', '校验中…')
                  : verify === 'ok'
                    ? t('Verified', '复算通过')
                    : t('Verify locally', '本地复算')}
              </button>
            </div>
          </div>
          <div className="proof-details">
            <p>
              {t(
                'Check the SHA-256 digest, replay the inputs and compare every score in your browser. The digest identifies the file. Model identity and usage require operator review.',
                '浏览器会验证 SHA-256 摘要并重放每次操作，逐项核对得分。摘要只用于确认文件一致性，模型身份和用量仍需人工审核。',
              )}
            </p>
            <code>SHA-256 · {track.sha256}</code>
            {verify === 'error' && (
              <Warning>
                {t(
                  'Could not verify the published data. Refresh the page and try again.',
                  '无法校验公开数据，请刷新重试。',
                )}
              </Warning>
            )}
          </div>
        </section>
      )}
    </>
  )
}
