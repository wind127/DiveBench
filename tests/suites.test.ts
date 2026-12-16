import test from 'node:test'
import assert from 'node:assert/strict'
import { checkSuite, getSuite, suites, testSeeds } from '../node/suites'
import { type AgentInfo, TASKS } from '../src/core/spec'
import { record } from '../src/core/record'
import { commonSuite, checkAgentKind } from '../src/core/suites'
import { Trial } from '../src/core/engine'
import { gatewayFingerprint, readGateways } from '../node/config'
import { chatBody } from '../node/adapters'
import { makeSensor } from '../src/render/sensor'
import { nodeSurface } from '../node/surface'

test('published suites use reproducible, nested seed pools and disjoint calibration seeds', () => {
  const main = testSeeds(12)
  assert.deepEqual(main, [396, 817, 3756, 5626, 3259, 9638, 2204, 8118, 4088, 4705, 6400, 2153])
  assert.deepEqual(getSuite('extended').seeds, main.slice(0, 6))
  assert.deepEqual(getSuite('json').seeds, getSuite('realtime').seeds)
  assert.deepEqual(getSuite('reference').seeds, testSeeds(20))
  for (const seed of [2, 4, 5, 17, 42, 80]) assert.equal(testSeeds(20).includes(seed), false)
  assert.throws(() => getSuite('constructor'))
})

test('a full suite rejects missing seeds even if all remaining seeds cover every task', () => {
  for (const [name, suite] of Object.entries(suites)) {
    const agent: AgentInfo = {
      kind: name === 'stream' ? 'stream' : name === 'reference' ? 'vision' : 'chat',
      name: 'Incomplete',
      version: '1',
    }
    const rows = suite.seeds.flatMap((seed) =>
      TASKS.map((task) => {
        const t = new Trial({ seed, task, pace: suite.pace })
        t.tick(t.limit)
        return record(t, agent, suite.env)
      }),
    )
    checkSuite(name, rows)
    assert.throws(() => checkSuite(name, rows.slice(TASKS.length)), /seed set/)
    assert.throws(() => checkSuite(name, rows.slice(1)), /every task/)
  }
})

test('a declared condition cannot be relabelled, pooled or mistaken for another controller class', () => {
  assert.equal(commonSuite([{ suite: 'json' }, { suite: 'json' }]), 'json')
  assert.throws(() => commonSuite([{ suite: 'json' }], 'realtime'), /different suite/)
  assert.throws(() => commonSuite([{ suite: 'realtime' }, { suite: 'json' }]), /Different/)
  assert.throws(() => commonSuite([{ suite: 'reference' }, {}]), /missing suite/)
  assert.equal(commonSuite([{}], 'reference'), 'reference')
  const agent: AgentInfo = { kind: 'vision', name: 'Visual', version: '1' }
  assert.throws(() => checkAgentKind('realtime', agent), /expects/)
  assert.throws(() => checkAgentKind('stream', agent), /expects/)
  checkAgentKind('realtime', { ...agent, kind: 'openai' })
  checkAgentKind('extended', { ...agent, kind: 'http' })
  checkAgentKind('json', { ...agent, kind: 'chat' })
})

test('the resume digest binds selected adapters but never credentials', () => {
  const configs = readGateways('examples/venus.json')
  const cfg = configs.get('venus')!
  const digest = gatewayFingerprint(['venus'], configs)
  assert.match(digest, /^[a-f0-9]{64}$/)
  cfg.token = 'dummy'
  configs.set('unused', { ...cfg, model: 'ignored' })
  assert.equal(gatewayFingerprint(['venus'], configs), digest)
  cfg.jsonMode = 'schema'
  assert.notEqual(gatewayFingerprint(['venus'], configs), digest)
  cfg.jsonMode = true
  cfg.endpoint = 'http://localhost:5000/test'
  assert.notEqual(gatewayFingerprint(['venus'], configs), digest)
})

test('paired model configs differ only in version and decoding constraint', () => {
  const screen = makeSensor(nodeSurface)(new Trial({ seed: 42, pace: 'standard', task: 'menu' }))
  for (const name of ['owl', 'qwen', 'venus']) {
    const a = readGateways('examples/' + name + '.json').get(name)!
    const b = readGateways('examples/' + name + '-schema.json').get(name)!
    assert.deepEqual(b, {
      ...a,
      jsonMode: 'schema',
      info: { ...a.info, version: a.info.version + '-schema1' },
    })
    assert.deepEqual(chatBody(screen, a, []).messages, chatBody(screen, b, []).messages)
  }
})
