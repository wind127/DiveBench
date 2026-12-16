import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowRight, Check, CheckCircle, LoaderCircle, Minus, PlayCircle } from 'lucide-react'
import {
  compareConditions,
  CONDITIONS,
  matchedModel,
  type Contrast,
  type MatchedCase,
  OUTCOMES,
  type Outcome,
} from '../core/conditions'
import { type Episode } from '../core/record'
import { TASKS, type Task } from '../core/spec'
import { type Board, loadTrack } from './data'
import { publicReplay } from './links'
import { StudyTabs } from './Intervention'
import {
  Heading,
  percent,
  reasonLabel,
  REPO,
  seconds,
  taskIcon,
  taskLabel,
  type Translate,
  useText,
  Warning,
} from './ui'
import './conditions.css'

type Comparison = ReturnType<typeof compareConditions>
function labels(mode: Contrast, t: Translate) {
  return mode === 'decoder'
    ? [t('Action schema', '动作格式约束'), t('JSON only', '仅 JSON')]
    : [t('Extended', '延长时限'), t('Standard', '标准时限')]
}
function textFor(outcome: Outcome, t: Translate) {
  return {
    gain: t('A only', '仅 A 完成'),
    loss: t('B only', '仅 B 完成'),
    both: t('Both', '均完成'),
    neither: t('Neither', '均未完成'),
  }[outcome]
}
function Mark({ value }: { value: Outcome }) {
  return (
    <span className={'case-mark case-' + value} aria-hidden="true">
      {value === 'gain' ? (
        'A'
      ) : value === 'loss' ? (
        'B'
      ) : value === 'both' ? (
        <Check size={16} />
      ) : (
        <Minus size={15} />
      )}
    </span>
  )
}

function Matrix({
  result,
  selected,
  pick,
}: {
  result: Comparison
  selected: MatchedCase
  pick: (pair: MatchedCase) => void
}) {
  const t = useText()
  const cells = useRef<(HTMLButtonElement | null)[]>([])
  function key(e: KeyboardEvent, row: number, column: number) {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      Home: [0, -column],
      End: [0, TASKS.length - 1 - column],
    }
    const move = moves[e.key]
    if (!move || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const i = row + move[0],
      j = column + move[1],
      next = result.cases[i]?.[j]
    if (!next) return
    pick(next)
    cells.current[i * TASKS.length + j]?.focus()
  }
  return (
    <section className="panel condition-cases">
      <div className="section-title">
        <h2>{t('Completed tasks', '任务完成情况')}</h2>
        <span className="proof-ok">
          <CheckCircle size={16} />
          {t('Verified pairs', '已核验配对')}
        </span>
      </div>
      <div className="case-key">
        {OUTCOMES.map((k) => (
          <span key={k}>
            <Mark value={k} />
            {textFor(k, t)} <b>{result.counts[k]}</b>
          </span>
        ))}
      </div>
      <table
        className="outcome-grid"
        aria-label={t('Completion by seed and task', '按种子和任务查看完成情况')}
      >
        <thead>
          <tr>
            <th scope="col">{t('Seed', '种子')}</th>
            {TASKS.map((task) => {
              const Icon = taskIcon[task],
                name = taskLabel(task, t)
              return (
                <th scope="col" key={task} title={name} aria-label={name}>
                  <Icon size={17} />
                  <span>{name}</span>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {result.cases.map((row, i) => (
            <tr key={row[0]!.seed}>
              <th scope="row">{row[0]!.seed}</th>
              {row.map((pair, j) => {
                const active = pair === selected
                const label =
                  taskLabel(pair.task, t) +
                  ' · ' +
                  t('Seed ', '种子 ') +
                  pair.seed +
                  ' · ' +
                  textFor(pair.outcome, t)
                return (
                  <td key={pair.task}>
                    <button
                      type="button"
                      ref={(el) => {
                        cells.current[i * TASKS.length + j] = el
                      }}
                      tabIndex={active ? 0 : -1}
                      aria-pressed={active}
                      aria-label={label}
                      title={label}
                      onKeyDown={(e) => key(e, i, j)}
                      onClick={() => pick(pair)}
                    >
                      <Mark value={pair.outcome} />
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="lab-caption">
        {t(
          'Select a cell or use the arrow keys to inspect both runs. A and B indicate which condition completed the task.',
          '选择任一格或按方向键查看配对记录。A 与 B 指单独完成任务的一组。',
        )}
      </p>
    </section>
  )
}
function CaseDetail({ item, mode }: { item: MatchedCase; mode: Contrast }) {
  const t = useText()
  const names = labels(mode, t)
  const pair = [item.a, item.b]
  const measures: [string, (e: Episode) => string][] = [
    [t('Outcome', '结果'), (ep) => reasonLabel(ep.metrics.reason, t)],
    [t('Progress', '进度'), (ep) => percent(ep.metrics.progress)],
    [
      t('Correct / attempts', '正确 / 尝试'),
      (ep) => ep.metrics.correct + ' / ' + ep.metrics.attempts,
    ],
    [t('Elapsed', '用时'), (ep) => seconds(ep.metrics.durationMs)],
    [t('Decisions', '决策请求'), (ep) => String(ep.calls.length)],
    [t('Score', '得分'), (ep) => ep.metrics.score.toFixed(2)],
  ]
  return (
    <section className="panel paired-case">
      <div className="section-title" aria-live="polite" aria-atomic="true">
        <h2>{taskLabel(item.task, t)}</h2>
        <span className="subtle">
          {t('Seed ', '种子 ')}
          {item.seed}
        </span>
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('Case', '单局')}</th>
            {names.map((label, i) => (
              <th key={label} scope="col">
                <b>{i ? 'B' : 'A'}</b> {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {measures.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {pair.map((ep, i) => (
                <td
                  key={i}
                  className={label === measures[0]![0] && ep.metrics.success ? 'success' : ''}
                >
                  {value(ep)}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row">{t('Replay', '回放')}</th>
            {pair.map((ep, i) => (
              <td key={i}>
                <a className="link" href={publicReplay(ep, CONDITIONS[mode][i]!)}>
                  <PlayCircle size={16} />
                  {t('Watch ', '查看 ')}
                  {i ? 'B' : 'A'}
                </a>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </section>
  )
}

function Result({
  result,
  mode,
  params,
}: {
  result: Comparison
  mode: Contrast
  params: URLSearchParams
}) {
  const t = useText()
  const pairs = result.cases.flat()
  const names = labels(mode, t)
  const [choice, setChoice] = useState(() => {
    const task = params.get('task'),
      seed = Number(params.get('seed'))
    const exact = pairs.find((c) => c.task === task && c.seed === seed)
    const candidates = TASKS.includes(task as Task) ? pairs.filter((c) => c.task === task) : pairs
    return (
      exact ??
      candidates.find((c) => c.outcome === 'gain' || c.outcome === 'loss') ??
      candidates[0]!
    )
  })
  const pick = (next: MatchedCase) => {
    setChoice(next)
    const query = new URLSearchParams({
      mode,
      agent: result.name,
      seed: String(next.seed),
      task: next.task,
    })
    window.history.replaceState(null, '', '#/lab/conditions?' + query.toString())
  }
  const active = pairs.find((c) => c.task === choice.task && c.seed === choice.seed) ?? pairs[0]!
  const { counts, total, complete } = result
  const signed = (n: number) => (n > 0 ? '+' : '') + Number(n.toFixed(1))
  return (
    <>
      <div className="contrast-layout">
        <Matrix result={result} selected={active} pick={pick} />
        <div className="contrast-side">
          <section className="panel paired-estimate">
            <div className="section-title">
              <h2>{t('Completion gap', '完成率差值')}</h2>
              <span>A − B</span>
            </div>
            {names.map((label, i) => {
              const n = counts.both + (i ? counts.loss : counts.gain)
              return (
                <div key={label} className="rate-bar">
                  <span>
                    <b>{i ? 'B' : 'A'}</b> {label}
                  </span>
                  <div>
                    <i style={{ width: (100 * n) / total + '%' }} />
                  </div>
                  <strong>
                    {n} / {total}
                  </strong>
                </div>
              )
            })}
            <p>
              <strong>
                {signed(complete.difference)} {t('pp', '个百分点')}
              </strong>
              {complete.ci95 && (
                <span>
                  {t('Paired 95% interval', '配对 95% 区间')} [
                  {complete.ci95.map(signed).join(', ')}]
                </span>
              )}
            </p>
          </section>
          <CaseDetail item={active} mode={mode} />
        </div>
      </div>
      <section className="panel lab-method">
        <div className="section-title">
          <h2>{t('What changed', '实验变量')}</h2>
        </div>
        <p>
          {mode === 'decoder'
            ? t(
                'Both runs use the same six tasks, 12 seeds, model weights, prompts, deadlines and extra delay of zero. A constrains generation to the allowed action schema. B requests a JSON object. An invalid command ends the run and remains a failure.',
                '两组使用相同的六项任务、12 个种子、模型权重、提示词和时限，均不加输入延迟。A 将生成结果限定在操作格式内，B 仅要求 JSON 对象。无效操作会终止本局，并计入失败。',
              )
            : t(
                'Both use the same action schema on the first six seeds. A gives five times the task duration and slows down motion and scheduled changes. The response-credit window also expands fivefold. The measured input and inference times stay in real milliseconds.',
                '两组使用同一动作格式约束和前六个种子。A 的任务时限和响应计分窗口延长为五倍，场景运动和预定指令变化相应放慢。输入和推理仍按真实毫秒计时。',
              )}
        </p>
        <p>
          {t(
            'The two conditions ran in separate blocks on the same host. Their scores remain on separate leaderboards. Completion differences use the same tasks and seeds, with 4,000 paired resamples of whole seeds. Intervals describe this sample. Timing can vary between runs.',
            '两种设置在同一台机器上分批测试，各自独立排名。完成率差值按相同任务和种子配对，以整个种子为单位重抽样 4000 次。区间只描述这些样本，实测耗时会随运行条件而变化。',
          )}
        </p>
        <div className="actions">
          {CONDITIONS[mode].map((id, i) => (
            <a
              key={id}
              className="link"
              href={'#/leaderboard/' + id + '/' + encodeURIComponent(result.name)}
            >
              {names[i]}
              <ArrowRight size={15} />
            </a>
          ))}
          <a
            className="link"
            href={REPO + '/blob/main/docs/MEASUREMENTS.md#matched-model-conditions'}
          >
            {t('All contrasts', '全部对照数据')}
            <ArrowRight size={15} />
          </a>
        </div>
      </section>
    </>
  )
}
type Data = { mode: Contrast; names: string[]; left: Episode[]; right: Episode[] }
function Compare({ data, name, params }: { data: Data; name: string; params: URLSearchParams }) {
  const t = useText()
  const result = useMemo(() => {
    try {
      return compareConditions(data.mode, name, data.left, data.right)
    } catch {
      return null
    }
  }, [data, name])
  return result ? (
    <Result key={name + data.mode} result={result} mode={data.mode} params={params} />
  ) : (
    <Warning>{t('These model settings could not be paired.', '两个模型设置无法配对。')}</Warning>
  )
}

export default function Conditions({
  board,
  error,
  params,
}: {
  board?: Board
  error: boolean
  params: URLSearchParams
}) {
  const t = useText()
  const [mode, setMode] = useState<Contrast>(params.get('mode') === 'pace' ? 'pace' : 'decoder')
  const [agent, setAgent] = useState(params.get('agent') ?? '')
  const [data, setData] = useState<Data>()
  const [issue, setIssue] = useState(false)
  useEffect(() => {
    if (!board) return
    let active = true
    async function load(source: Board) {
      const ids = CONDITIONS[mode]
      const [a, b] = ids.map((id) => source.tracks.find((entry) => entry.id === id))
      if (!a || !b) throw new Error('Missing track')
      const [left, right] = await Promise.all([loadTrack(a), loadTrack(b)])
      const names = a.rows.flatMap(({ agent }) =>
        b.rows.some((r) => matchedModel(mode, agent, r.agent)) ? [agent.name] : [],
      )
      if (!names.length) throw new Error('No matching agents')
      if (active) setData({ mode, names, left, right })
    }
    load(board).catch(() => {
      if (active) setIssue(true)
    })
    return () => {
      active = false
    }
  }, [board, mode])
  const current = data?.mode === mode ? data : undefined
  const name = current?.names.includes(agent) ? agent : (current?.names[0] ?? '')
  const change = (next: Contrast, model: string) => {
    setIssue(false)
    setMode(next)
    setAgent(model)
    window.history.replaceState(
      null,
      '',
      '#/lab/conditions?' + new URLSearchParams({ mode: next, agent: model }).toString(),
    )
  }
  return (
    <>
      <Heading
        title={t('Model settings', '模型设置对照')}
        sub={t(
          'How often does the same model complete a task in just one of two conditions?',
          '同一模型、同一任务，更改一项设置后，有多少次结果发生了变化？',
        )}
      >
        <StudyTabs active="conditions" />
      </Heading>
      <div className="filters condition-controls">
        <div className="segments">
          <button
            aria-pressed={mode === 'decoder'}
            onClick={() => {
              if (mode !== 'decoder') change('decoder', name)
            }}
          >
            {t('Action format', '动作格式')}
          </button>
          <button
            aria-pressed={mode === 'pace'}
            onClick={() => {
              if (mode !== 'pace') change('pace', name)
            }}
          >
            {t('Task pace', '任务节奏')}
          </button>
        </div>
        {current && (
          <select
            className="control"
            aria-label={t('Vision model', '视觉模型')}
            value={name}
            onChange={(e) => change(mode, e.target.value)}
          >
            {current.names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        )}
      </div>
      {error || issue ? (
        <Warning>
          {t('Could not verify both sets of model evidence.', '两组模型记录未能通过核验。')}
        </Warning>
      ) : current ? (
        <Compare data={current} name={name} params={params} />
      ) : (
        <p role="status" className="muted">
          <LoaderCircle className="spin" />
          {t('Verifying both tracks…', '正在复算两条赛道…')}
        </p>
      )}
    </>
  )
}
