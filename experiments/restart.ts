import { intervene } from '../node/intervene'
import { watchInstruction } from '../src/agents/restart'
import { interruptEnv } from '../src/core/interrupt'
import { reduceRestart, STEER_MS } from '../src/core/restart'
import { runPaired } from './paired'

await runPaired({
  study: 'restart',
  task: 'redirect',
  env: interruptEnv,
  id: 'instruction-restart-v1',
  agent: (base, treatment) => watchInstruction(base, treatment ? 'restart' : 'finish'),
  interrupt: (session) => intervene(session, STEER_MS),
  reduce: reduceRestart,
  describe: (s) =>
    s.policies.map(
      (g) => g.mode + ' ' + g.current + '/' + g.count + ' current, ' + g.restarts + ' restarted',
    ),
})
