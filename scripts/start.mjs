/** Use Node built-ins until the clean installation has finished. */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: { 'no-open': { type: 'boolean' }, check: { type: 'boolean' } },
})
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 12))
  throw new Error('DiveBench needs Node.js 22.12 or newer.')
if (!existsSync('node_modules')) {
  if (!process.env.npm_execpath) throw new Error('Run npm start from the project folder.')
  console.log('Installing the locked dependencies for the first run…')
  const setup = spawnSync(
    process.execPath,
    [process.env.npm_execpath, 'ci', '--include=dev', '--no-audit', '--no-fund'],
    { stdio: 'inherit', windowsHide: true },
  )
  if (setup.error || setup.status !== 0)
    throw setup.error ?? new Error('npm ci failed. Check the installation log above.')
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const missing = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter(
  (k) => !existsSync('node_modules/' + k + '/package.json'),
)
if (missing.length)
  throw new Error('Incomplete dependencies. Run npm ci first. Missing ' + missing.join(', '))

const { build, preview } = await import('vite')
await build({ logLevel: 'warn' })
const server = await preview({
  preview: {
    host: '127.0.0.1',
    port: 4174,
    strictPort: false,
    open: !values.check && !values['no-open'] && !process.env.CI,
  },
  logLevel: 'warn',
})
try {
  const url = server.resolvedUrls?.local[0]
  if (!url || !url.startsWith('http://127.0.0.1:')) throw new Error('No local URL available')
  async function get(file) {
    const res = await fetch(new URL(file, url), {
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) throw new Error('Could not load ' + file)
    return Buffer.from(await res.arrayBuffer())
  }
  const html = (await get('')).toString()
  if (!html.includes('DiveBench') || !html.includes('type="module"'))
    throw new Error('Missing DiveBench application')
  const board = JSON.parse((await get('data/board.json')).toString())
  if (!board.tracks?.length) throw new Error('No benchmark tracks')
  for (const track of board.tracks) {
    if (!/^[-a-z0-9]+\.json$/.test(track.file)) throw new Error('Invalid track filename')
    const digest = createHash('sha256')
      .update(await get('data/' + track.file))
      .digest('hex')
    if (digest !== track.sha256) throw new Error('Leaderboard data mismatch for ' + track.id)
  }
  console.log('\nDiveBench is ready at ' + url)
  console.log('Verified the homepage and ' + board.tracks.length + ' leaderboard file hashes.')
  if (values.check) await server.close()
  else console.log('Press Ctrl+C to stop.')
} catch (error) {
  await server.close()
  throw error
}
