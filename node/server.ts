import { parseArgs } from 'node:util'
import { existsSync } from 'node:fs'
import { makeBridge } from './bridge'
import { readGateways } from './config'

const { values } = parseArgs({ options: { config: { type: 'string' }, port: { type: 'string' } } })
if (!existsSync('dist/index.html'))
  throw new Error('Run npm run build before starting the local arena')
const gateways = readGateways(values.config)
const port = Number(values.port ?? 4174)
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('Choose a port from 1024 to 65535')
const server = makeBridge(gateways)
server.listen(port, '127.0.0.1', () => {
  console.log('DiveBench · http://127.0.0.1:' + port + ' · ' + gateways.size + ' external agent(s)')
})
