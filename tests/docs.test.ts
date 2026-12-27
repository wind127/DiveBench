import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CN, Footer } from '../src/web/ui'

const docs = [
  'README.md',
  'README.zh-CN.md',
  'OFFLINE.md',
  'CONTRIBUTING.md',
  '.github/PULL_REQUEST_TEMPLATE.md',
  ...readdirSync('docs')
    .filter((s) => s.endsWith('.md'))
    .map((s) => join('docs', s)),
]
const read = (file: string) => readFileSync(file, 'utf8')
function anchors(file: string) {
  return read(file)
    .split(/\r?\n/)
    .filter((s) => /^#{1,6} /.test(s))
    .map((line) =>
      line
        .replace(/^#+\s+/, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}_ -]/gu, '')
        .replaceAll(' ', '-'),
    )
}
test('release documentation links to existing repository assets, headings and public views', () => {
  const errors: string[] = []
  for (const source of docs) {
    const links = read(source).matchAll(/(?:\]\(|(?:href|src)=")([^)"\s]+)/g)
    for (const m of links) {
      const link = m[1]!
      if (link.startsWith('https://wind127.github.io/DiveBench/')) {
        if (
          !/^https:\/\/wind127\.github\.io\/DiveBench\/(?:#\/(?:arena|leaderboard|desktop|guide|lab|replays)(?:[/?].*)?)?$/.test(
            link,
          )
        )
          errors.push(source + ' points to unknown view ' + link)
        continue
      }
      if (link.startsWith('https://')) continue
      const [path, fragment] = link.split('#')
      const file = path ? resolve(dirname(source), path) : resolve(source)
      if (relative('.', file).startsWith('..') || !existsSync(file)) {
        errors.push(source + ' points to missing file ' + link)
      } else if (fragment && file.endsWith('.md') && !anchors(file).includes(fragment)) {
        errors.push(source + ' points to missing heading ' + link)
      }
    }
  }
  assert.deepEqual(errors, [])
})

test('the package, lockfile, citation and site identify the same release', () => {
  const pkg = JSON.parse(read('package.json'))
  const lock = JSON.parse(read('package-lock.json'))
  assert.equal(lock.version, pkg.version)
  assert.equal(lock.packages[''].version, pkg.version)
  assert.equal(lock.packages[''].license, pkg.license)
  assert.match(
    read('CITATION.cff'),
    new RegExp('^version: ["\']?' + pkg.version + '["\']?\\s*$', 'm'),
  )
  for (const zh of [false, true]) {
    const footer = renderToStaticMarkup(
      createElement(CN.Provider, { value: zh }, createElement(Footer)),
    )
    assert.equal(footer.match(/DiveBench <span>([^<]+)<\/span>/)?.[1], 'v' + pkg.version)
  }
  assert.ok(read('index.html').includes(pkg.description))
  assert.ok(read('README.md').includes(pkg.description))
  assert.ok(read('README.zh-CN.md').includes(pkg.description))
})
