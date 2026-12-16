import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadImage } from '@napi-rs/canvas'

test('the GitHub demo covers the entire recorded 11 s duel and fits in 3 MiB', () => {
  const gif = readFileSync('docs/assets/duel.gif')
  assert.equal(gif.toString('ascii', 0, 6), 'GIF89a')
  assert.equal(gif.readUInt16LE(6), 1200)
  assert.equal(gif.readUInt16LE(8), 480)
  assert.ok(gif.byteLength <= 3 * 1024 * 1024)
  const table = (packed: number) => (packed & 128 ? 3 * (2 << (packed & 7)) : 0)
  let cursor = 13 + table(gif[10]!)
  let frames = 0,
    duration = 0
  // Skip GIF data sub-blocks without treating compressed pixels as markers.
  function skip() {
    while (gif[cursor]) cursor += gif[cursor]! + 1
    assert.equal(gif[cursor++], 0)
  }
  while (cursor < gif.length && gif[cursor] !== 0x3b) {
    const marker = gif[cursor++]
    if (marker === 0x21) {
      if (gif[cursor++] === 0xf9) duration += gif.readUInt16LE(cursor + 2) * 10
      skip()
    } else {
      assert.equal(marker, 0x2c)
      frames++
      cursor += 9 + table(gif[cursor + 8]!) + 1
      skip()
    }
  }
  assert.equal(gif[cursor], 0x3b)
  assert.equal(cursor + 1, gif.length)
  assert.equal(frames, 110)
  assert.equal(duration, 11000)
})

test('the loading poster fits the task and the social preview matches its metadata', async () => {
  for (const [path, w, h] of [
    ['public/poster.webp', 960, 540],
    ['docs/assets/social.png', 1200, 630],
  ] as const) {
    const image = await loadImage(readFileSync(path))
    assert.deepEqual([image.width, image.height], [w, h])
  }
  assert.ok(readFileSync('index.html', 'utf8').includes('main/docs/assets/social.png'))
  for (const doc of ['README.md', 'README.zh-CN.md']) {
    const text = readFileSync(doc, 'utf8')
    assert.ok(text.includes('docs/assets/duel.gif'))
    assert.ok(text.includes('docs/assets/arena.png'))
  }
})
