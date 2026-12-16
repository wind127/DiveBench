import { crc32, deflateSync } from 'node:zlib'

function chunk(name: string, data: Buffer) {
  const out = Buffer.allocUnsafe(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(name, 4, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

/** Unfiltered lossless RGBA rows, tuned for latency over a small file. */
export function screenPng(rgba: Uint8ClampedArray, width: number, height: number) {
  const stride = width * 4
  if (rgba.length !== stride * height) throw new Error('Invalid RGBA buffer')
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  const pixels = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength)
  const scanlines = Buffer.allocUnsafe((stride + 1) * height)
  for (let row = 0; row < height; row++) {
    const offset = (stride + 1) * row
    scanlines[offset] = 0
    pixels.copy(scanlines, offset + 1, row * stride, row * stride + stride)
  }
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(scanlines, { level: 1 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
  return 'data:image/png;base64,' + png.toString('base64')
}
