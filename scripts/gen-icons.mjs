#!/usr/bin/env node
/**
 * Writes the PWA icons as PNGs with no image library — just zlib and the PNG
 * container format. Re-run with `npm run icons` after changing the design.
 */
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')

const BG = [11, 13, 18]
const ACCENT = [74, 222, 128]
const SCREEN = [15, 23, 20]

function crc32(buf) {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function png(size, pixel) {
  const stride = size * 3
  const raw = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0 // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y, size)
      const off = y * (stride + 1) + 1 + x * 3
      raw[off] = r
      raw[off + 1] = g
      raw[off + 2] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Signed distance to a rounded rectangle, used to draw crisp shapes. */
function roundedRect(x, y, cx, cy, halfW, halfH, radius) {
  const dx = Math.abs(x - cx) - (halfW - radius)
  const dy = Math.abs(y - cy) - (halfH - radius)
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0))
  return outside + Math.min(Math.max(dx, dy), 0) - radius
}

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ]
}

/** A phone body with a magnifier lens over it. `pad` shrinks it for maskable. */
function draw(pad) {
  return (x, y, size) => {
    const s = size / 512
    const scale = 1 - pad
    // Nudge so the phone + magnifier composition sits centred in the square.
    const cx = size / 2 - 44 * s * scale
    const cy = size / 2 + 6 * s * scale

    let colour = BG

    // Phone body.
    const bodyW = 150 * s * scale
    const bodyH = 236 * s * scale
    const body = roundedRect(x, y, cx - 26 * s * scale, cy, bodyW / 2, bodyH / 2, 34 * s * scale)
    if (body < 0) colour = ACCENT
    const screen = roundedRect(x, y, cx - 26 * s * scale, cy, bodyW / 2 - 14 * s, bodyH / 2 - 16 * s, 24 * s)
    if (screen < 0) colour = SCREEN

    // Magnifier, drawn on top: an opaque lens so the phone edge does not show
    // through it, then the ring and the handle.
    const lensX = cx + 54 * s * scale
    const lensY = cy - 30 * s * scale
    const lensR = 84 * s * scale
    const distance = Math.hypot(x - lensX, y - lensY)
    if (distance < lensR) colour = mix(BG, ACCENT, 0.18)
    if (Math.abs(distance - lensR) - 13 * s < 0) colour = ACCENT

    const hx = lensX + 60 * s * scale
    const hy = lensY + 60 * s * scale
    const handle = pointToSegment(x, y, hx, hy, hx + 62 * s * scale, hy + 62 * s * scale) - 15 * s
    if (handle < 0) colour = ACCENT

    return colour
  }
}

function pointToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

mkdirSync(OUT, { recursive: true })
const files = [
  ['icon-192.png', 192, draw(0.06)],
  ['icon-512.png', 512, draw(0.06)],
  // Maskable icons get cropped to a circle on Android, so leave a wide margin.
  ['icon-maskable-512.png', 512, draw(0.28)],
]
for (const [name, size, painter] of files) {
  writeFileSync(join(OUT, name), png(size, painter))
  console.log('wrote', name)
}
