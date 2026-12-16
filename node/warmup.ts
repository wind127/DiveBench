import { parseArgs } from 'node:util'
import { TASKS } from '../src/core/spec'
import { Trial } from '../src/core/engine'
import { makeSensor } from '../src/render/sensor'
import { createGateway } from './adapters'
import { readGateways } from './config'
import { nodeSurface } from './surface'

const { values } = parseArgs({
  options: { agents: { type: 'string' }, config: { type: 'string' } },
})
const cfg = readGateways(values.config).get(values.agents ?? '')
if (
  !cfg ||
  cfg.info.kind !== 'chat' ||
  new URL(cfg.endpoint).hostname !== '127.0.0.1' ||
  cfg.token
) {
  throw new Error('Select one uncredentialed local vision chat agent with --config and --agents.')
}
const sensor = makeSensor(nodeSurface)
for (const task of TASKS) {
  const t = new Trial({ task, seed: 42, pace: 'standard' })
  const start = performance.now()
  try {
    const decision = await createGateway(cfg).decide(sensor(t), AbortSignal.timeout(60000))
    console.log(task, Math.round(performance.now() - start) + ' ms', decision.actions[0]?.type)
  } catch {
    console.log(task, 'No valid action returned during warmup')
    process.exitCode = 1
  }
}
