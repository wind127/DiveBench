/** Shared local-only launcher for two-condition, unranked model experiments. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { createGateway } from '../node/adapters'
import { readGateways } from '../node/config'
import { nodeSurface } from '../node/surface'
import { testSeeds } from '../node/suites'
import type { Agent } from '../src/agents/protocol'
import { DESKTOP_SEEDS } from '../src/core/desktop'
import { type Model, MODELS } from '../src/core/menuStudy'
import { collection, type Episode, identical, parseEvidence, verify } from '../src/core/record'
import { Session } from '../src/core/runner'
import { type Environment, VERSION } from '../src/core/spec'
import { makeSensor } from '../src/render/sensor'

type Study = 'menu' | 'restart'
function pool(study: Study) {
  return Array.from(
    { length: 12 },
    (_, i) =>
      createHash('sha256')
        .update('DiveBench-v1-' + study + '-' + i)
        .digest()
        .readUInt32BE(0) % 10000,
  )
}

export async function runPaired<T extends { model: Model }>(options: {
  study: Study
  task: 'redirect' | 'menu'
  env: Environment
  id: string
  agent: (base: Agent, treatment: boolean) => Agent
  interrupt?: (session: Session) => Promise<void>
  reduce: (episodes: Episode[], model: Model, seeds: number[]) => T
  describe: (summary: T) => string[]
}) {
  const { values } = parseArgs({
    options: {
      agent: { type: 'string' },
      out: { type: 'string' },
      index: { type: 'boolean' },
      check: { type: 'boolean' },
    },
  })
  const { study, task, env, reduce, describe } = options
  const all = [...testSeeds(20), ...DESKTOP_SEEDS, ...pool('menu'), ...pool('restart'), 42]
  if (new Set(all).size !== all.length) throw new Error('Experiment seed collision')
  const seeds = pool(study)
  if (values.index || values.check) {
    const folder = join('public', 'data', study)
    const file = join(folder, 'index.json')
    const points = MODELS.map((model) => {
      const bytes = readFileSync(join(folder, model.key + '.json'))
      const { episodes } = parseEvidence(bytes.toString('utf8'))
      const summary = reduce(episodes, model, seeds)
      console.log(model.name, describe(summary))
      return { ...summary, sha256: createHash('sha256').update(bytes).digest('hex') }
    })
    const manifest = { protocol: VERSION, seeds, points }
    if (values.check) {
      if (!identical(manifest, JSON.parse(readFileSync(file, 'utf8'))))
        throw new Error('Outdated ' + study + ' study manifest')
    } else writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n')
    console.log('Verified ' + seeds.length * 2 * MODELS.length + ' ' + study + ' study trials')
    return
  }
  const model = MODELS.find((m) => m.key === values.agent)
  const path = values.out
  if (!model || !path)
    throw new Error('Use experiments/local.mjs with --suite ' + study + ' and one model')
  if (existsSync(path) || existsSync(path + '.ndjson')) throw new Error('Choose a fresh output')
  mkdirSync(dirname(path), { recursive: true })
  const cfg = readGateways('examples/' + model.key + '-schema.json').get(model.key)!
  if (
    cfg.info.name !== model.name ||
    cfg.info.kind !== 'chat' ||
    cfg.jsonMode !== 'schema' ||
    cfg.endpoint !== 'http://127.0.0.1:17631/v1/chat/completions' ||
    cfg.token ||
    !createGateway(cfg).unmetered
  )
    throw new Error('Expected a pinned, local, uncredentialed model')
  const sensor = makeSensor(nodeSurface)
  const episodes: Episode[] = []
  writeFileSync(path + '.ndjson', JSON.stringify({ experiment: options.id, seeds, model }) + '\n', {
    flag: 'wx',
  })
  for (const [i, seed] of seeds.entries()) {
    for (const treatment of i % 2 === 0 ? [false, true] : [true, false]) {
      const agent = options.agent(createGateway(cfg), treatment)
      const session = new Session({
        settings: { task, seed, pace: 'standard' },
        env,
        agent,
        sensor,
      })
      const [, ep] = await Promise.all([options.interrupt?.(session), session.run()])
      episodes.push(ep)
      appendFileSync(path + '.ndjson', JSON.stringify(ep) + '\n')
      console.log(
        episodes.length,
        agent.info.name,
        seed,
        ep.metrics.reason,
        ep.metrics.correct,
        ep.metrics.attempts,
      )
    }
  }
  const data = verify(collection(episodes))
  console.log(reduce(data.episodes, model, seeds))
  writeFileSync(path, JSON.stringify(data) + '\n', { flag: 'wx' })
}
