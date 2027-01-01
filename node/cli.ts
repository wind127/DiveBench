import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { setImmediate as nextTurn, setTimeout as pause } from 'node:timers/promises'
import { z } from 'zod'
import {
  type AgentInfo,
  DEFAULT_ENV,
  ENVIRONMENT,
  MAX_CALLS,
  SETTINGS,
  TASKS,
  VERSION,
} from '../src/core/spec'
import {
  assertComparable,
  collection,
  type Episode,
  identical,
  paired,
  parseEvidence,
  rank,
  verify,
} from '../src/core/record'
import { attribution } from '../src/core/timing'
import { Session } from '../src/core/runner'
import { checkAgentKind, commonSuite, SUITE } from '../src/core/suites'
import { csvReport } from '../src/core/csv'
import { createPilot, PILOTS, trainReader } from '../src/agents/vision'
import { makeSensor } from '../src/render/sensor'
import { createGateway } from './adapters'
import { nodeSurface } from './surface'
import { gatewayFingerprint, readGateways } from './config'
import { checkSuite, getSuite } from './suites'

const { values: o, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  strict: true,
  options: {
    agents: { type: 'string' },
    config: { type: 'string' },
    tasks: { type: 'string' },
    seeds: { type: 'string' },
    clock: { type: 'string' },
    pace: { type: 'string' },
    delay: { type: 'string' },
    interval: { type: 'string' },
    'max-calls': { type: 'string' },
    out: { type: 'string' },
    csv: { type: 'boolean' },
    json: { type: 'boolean' },
    full: { type: 'boolean' },
    resume: { type: 'boolean' },
    'seed-break': { type: 'string' },
    quiet: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    suite: { type: 'string' },
  },
})
const command = positionals.shift()
const help = `DiveBench · ${VERSION}
  npm run bench -- [--agents vector,pixel,anchor] [--config agents.json]
    [--suite reference|realtime|extended|json|stream] (sets all tasks, seeds, clock, pace and timing)
    [--tasks ${TASKS.join(',')}] [--seeds 42,81,107]
    [--clock virtual|wall] [--pace standard|extended] [--delay 200] [--interval 80]
    [--max-calls ${MAX_CALLS}] [--seed-break 0] [--out runs/test.json] [--quiet] [--resume]
  npm run verify -- path.json [path2.json ...] [--full] [--suite name]
  node divebench.mjs merge path.json path2.json --out combined.json [--full] [--suite name]
  npm run report -- path.json [path2.json ...] [--csv|--json] [--full] [--out report.csv]

Clock defaults to virtual for reference policies and wall for any external agent.
All durations use milliseconds. Existing outputs are preserved.`

function csvList(s: string) {
  const list = s.split(',').map((a) => a.trim())
  if (!list.length || list.some((a) => !a) || new Set(list).size !== list.length)
    throw new Error('Expected distinct comma-separated values')
  return list
}
function integer(s: string) {
  if (!/^(0|[1-9]\d*)$/.test(s)) throw new Error('Expected nonnegative integer, got ' + s)
  return Number(s)
}
function safeWrite(path: string, data: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, data + '\n', { encoding: 'utf8', flag: 'wx' })
}
function printScores(episodes: Episode[]) {
  const rows = rank(episodes, !!o.full)
  const summary = rows.map(({ agent, summary: m, ci95 }) => ({
    agent: agent.name,
    score: m.score,
    ci95: ci95?.join('–') ?? '—',
    success: m.completed + '/' + m.count,
    accuracy: (100 * m.accuracy).toFixed(1) + '%',
    response_ms: m.responseP50,
    completion_ms: m.completionP50,
    interrupt_ms: m.interruptP50,
    responded: m.interrupted + '/' + m.interruptionCount,
    USD: m.cost.usd ?? 'n/a',
  }))
  console.table(summary)
  return rows
}
async function run() {
  if (positionals.length) throw new Error('Unexpected positional arguments')
  const endpoints = readGateways(o.config)
  if (o.config && !o.agents) throw new Error('Select the configured agent with --agents')
  const suite = o.suite !== undefined ? getSuite(o.suite) : undefined
  if (
    suite &&
    [o.seeds, o.tasks, o.clock, o.pace, o.delay, o.interval, o['max-calls']].some(
      (v) => v !== undefined,
    )
  )
    throw new Error('A suite fixes the tasks, seeds and timing. Omit --suite for a custom run.')
  const names = csvList(o.agents ?? PILOTS.join(','))
  const tasks = csvList(o.tasks ?? TASKS.join(',')).map((x) => SETTINGS.shape.task.parse(x))
  const seeds =
    suite?.seeds ?? csvList(o.seeds ?? '42').map((x) => SETTINGS.shape.seed.parse(integer(x)))
  const pace = suite?.pace ?? SETTINGS.shape.pace.parse(o.pace ?? 'standard')
  const external = names.some((n) => endpoints.has(n))
  const env =
    suite?.env ??
    ENVIRONMENT.parse({
      ...DEFAULT_ENV,
      callLimit: integer(o['max-calls'] ?? String(MAX_CALLS)),
      clock: o.clock ?? (external ? 'wall' : 'virtual'),
      delayMs: o.delay === undefined ? DEFAULT_ENV.delayMs : integer(o.delay),
      intervalMs: o.interval === undefined ? DEFAULT_ENV.intervalMs : integer(o.interval),
    })
  if (env.clock === 'virtual' && external) throw new Error('External agents require wall time')
  const seedBreak = z
    .number()
    .int()
    .min(0)
    .max(600000)
    .parse(integer(o['seed-break'] ?? '0'))
  const reader = trainReader(nodeSurface)
  const factories = names.map((name) => {
    const endpoint = endpoints.get(name)
    if (endpoint) return () => createGateway(endpoint)
    const pilot = PILOTS.find((p) => p === name)
    if (!pilot)
      throw new Error('Unknown agent ' + name + '; use --config to register external agents')
    return () => createPilot(pilot, reader, env.delayMs)
  })
  const agents: AgentInfo[] = factories.map((f) => f().info)
  if (new Set(agents.map((a) => a.name)).size !== agents.length)
    throw new Error('Duplicate agent display name')
  const label = o.suite === undefined ? undefined : SUITE.parse(o.suite)
  if (label) {
    for (const a of agents) checkAgentKind(label, a)
    for (const name of names) {
      const cfg = endpoints.get(name)
      if (cfg?.info.kind === 'chat' && cfg.jsonMode !== (label === 'json' ? true : 'schema'))
        throw new Error(
          'The selected chat decoder differs from the ' +
            label +
            ' suite. Use jsonMode ' +
            (label === 'json' ? 'true' : '"schema"') +
            '.',
        )
    }
  }
  const plan = seeds.flatMap((seed, i) =>
    tasks.flatMap((task, j) =>
      factories.map((_, k) => {
        const index = (i + j + k) % factories.length
        return { index, settings: { seed, task, pace }, agent: agents[index]! }
      }),
    ),
  )
  if (plan.length > 5000) throw new Error('At most 5000 episodes per collection')
  const path = resolve(o.out ?? 'runs/' + env.clock + '-' + Date.now() + '.json')
  const checkpoint = path + '.ndjson'
  if (existsSync(path)) throw new Error('Choose a new output path. File exists: ' + path)
  const episodes: Episode[] = []
  const header = {
    protocol: VERSION,
    seeds,
    tasks,
    agents,
    pace,
    env,
    ...(label ? { suite: label } : {}),
    ...(seedBreak ? { seedBreak } : {}),
    ...(external ? { gatewaySha256: gatewayFingerprint(names, endpoints) } : {}),
  }
  if (o.resume) {
    const raw = readFileSync(checkpoint, 'utf8')
    const [first, ...lines] = raw.trim().split(/\r?\n/)
    if (!identical(JSON.parse(first!), header))
      throw new Error('Checkpoint settings do not match this run')
    for (const [i, line] of lines.entries()) {
      const ep = verify(collection([JSON.parse(line)])).episodes[0]!
      if (
        !identical(ep.agent, plan[i]?.agent) ||
        !identical(ep.settings, plan[i]?.settings) ||
        !identical(ep.env, env)
      )
        throw new Error('Checkpoint plan mismatch')
      episodes.push(ep)
    }
    // A process may have stopped immediately after a complete JSON value, before its newline.
    if (episodes.length < plan.length && !raw.endsWith('\n')) appendFileSync(checkpoint, '\n')
  } else safeWrite(checkpoint, JSON.stringify(header))
  const sensor = makeSensor(nodeSurface)
  console.log(
    `${plan.length} episodes · ${env.clock} · ${pace} · ${env.delayMs} ms imposed delay · ${env.intervalMs} ms interval`,
  )
  for (let i = episodes.length; i < plan.length; i++) {
    const { index, settings } = plan[i]!
    if (seedBreak && i > 0 && settings.seed !== plan[i - 1]!.settings.seed) {
      if (!o.quiet)
        console.log('Pausing ' + seedBreak + ' ms between seeds, outside the episode clock.')
      await pause(seedBreak)
    }
    const session = new Session({
      settings,
      env,
      sensor,
      agent: factories[index]!(),
      onError: (e) => {
        console.error(
          'Agent error:',
          e instanceof z.ZodError
            ? 'Invalid response shape'
            : e instanceof Error
              ? e.message.slice(0, 220)
              : 'No response',
        )
      },
    })
    const ep = await session.run()
    episodes.push(ep)
    appendFileSync(checkpoint, JSON.stringify(ep) + '\n')
    // A virtual run otherwise stays on one microtask chain. Let native canvas
    // finalizers reclaim screenshot buffers between episodes.
    if (env.clock === 'virtual') await nextTurn()
    if (!o.quiet)
      console.log(
        `[${i + 1}/${plan.length}] ${ep.agent.name.padEnd(11)} ${settings.task.padEnd(10)} #${settings.seed} ${ep.metrics.reason} · ${ep.metrics.score} · ${ep.metrics.durationMs} ms`,
      )
  }
  const output = verify(collection(episodes, label))
  const text = JSON.stringify(output)
  if (Buffer.byteLength(text) + 1 > 64 * 1024 * 1024)
    throw new Error(
      'The collection exceeds 64 MiB. Your NDJSON checkpoint is intact. Use smaller seed batches.',
    )
  safeWrite(path, text)
  printScores(episodes)
  console.log('Verified and saved ' + path)
}
function report() {
  if (!positionals.length) throw new Error('Provide one or more evidence files')
  const sources = positionals.map((path) => parseEvidence(readFileSync(path, 'utf8')))
  const label = commonSuite(sources, o.suite)
  const episodes = sources.flatMap((data) => data.episodes)
  if (label) checkSuite(label, episodes)
  if (command === 'merge') {
    if (!o.out) throw new Error('Provide an output with --out')
    const merged = verify(collection(episodes, label))
    printScores(merged.episodes)
    const text = JSON.stringify(merged)
    if (Buffer.byteLength(text) + 1 > 64 * 1024 * 1024)
      throw new Error('Merged evidence exceeds 64 MiB')
    safeWrite(o.out, text)
    return
  }
  if (command === 'verify') {
    if (o.full) {
      assertComparable(episodes, true)
      for (const ep of episodes) attribution(ep)
    }
    console.log(
      `Verified ${episodes.length} episodes in ${positionals.length} file(s) · ${VERSION}`,
    )
    return
  }
  let output
  if (o.csv) {
    assertComparable(episodes, !!o.full)
    if (o.json) throw new Error('Choose either --csv or --json')
    output = csvReport(episodes, label)
  } else if (o.json || o.out) {
    const rows = rank(episodes, !!o.full)
    output = JSON.stringify(
      {
        protocol: VERSION,
        suite: label,
        env: episodes[0]!.env,
        pace: episodes[0]!.settings.pace,
        rows,
        leaderDifferences: rows
          .slice(1)
          .map((row) => ({ vs: row.agent.name, ...paired(rows[0]!, row) })),
      },
      null,
      2,
    )
  } else {
    printScores(episodes)
    return
  }
  if (o.out) safeWrite(o.out, output)
  else console.log(output)
}

try {
  if (o.help || !command) console.log(help)
  else if (command === 'run') await run()
  else if (command === 'verify' || command === 'report' || command === 'merge') report()
  else throw new Error('Unknown command. Try --help.')
} catch (e) {
  console.error(
    'DiveBench:',
    e instanceof z.ZodError
      ? 'Invalid data at ' + e.issues[0]?.path.join('.') + ': ' + e.issues[0]?.code
      : e instanceof Error
        ? e.message
        : 'Unknown error',
  )
  process.exitCode = 1
}
