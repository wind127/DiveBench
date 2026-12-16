/** An unranked display ablation on a disjoint set of menu seeds. */
import { screenPng } from '../node/png'
import { maskInstruction } from '../src/agents/mask'
import { menuEnv, reduceMenu } from '../src/core/menuStudy'
import { runPaired } from './paired'

await runPaired({
  study: 'menu',
  task: 'menu',
  env: menuEnv,
  id: 'instruction-mask-v1',
  agent: (base, masked) =>
    masked
      ? maskInstruction(base, screenPng)
      : { ...base, info: { ...base.info, name: base.info.name + ' full' } },
  reduce: reduceMenu,
  describe: (s) =>
    s.conditions.map(
      (g) =>
        g.completed +
        '/' +
        g.count +
        ' completed, ' +
        g.header +
        '/' +
        g.clicks +
        ' clicks in banner',
    ),
})
