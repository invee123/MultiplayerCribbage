/**
 * Minimal ISO/IEC 18004 QR Code generator (Byte mode, EC Level M, Versions 1–9).
 * Zero external dependencies — encodes URLs up to 180 UTF-8 bytes into an inline SVG path.
 */

type VersionSpec = {
  version: number
  ecPerBlock: number
  blocks: readonly (readonly [count: number, dataWords: number])[]
  align: readonly number[]
}

const VERSIONS: readonly VersionSpec[] = [
  { version: 1, ecPerBlock: 10, blocks: [[1, 16]], align: [] },
  { version: 2, ecPerBlock: 16, blocks: [[1, 28]], align: [6, 18] },
  { version: 3, ecPerBlock: 26, blocks: [[1, 44]], align: [6, 22] },
  { version: 4, ecPerBlock: 18, blocks: [[2, 32]], align: [6, 26] },
  { version: 5, ecPerBlock: 24, blocks: [[2, 43]], align: [6, 30] },
  { version: 6, ecPerBlock: 16, blocks: [[4, 27]], align: [6, 34] },
  { version: 7, ecPerBlock: 18, blocks: [[4, 31]], align: [6, 22, 38] },
  {
    version: 8,
    ecPerBlock: 22,
    blocks: [
      [2, 38],
      [2, 39],
    ],
    align: [6, 24, 42],
  },
  {
    version: 9,
    ecPerBlock: 22,
    blocks: [
      [3, 36],
      [2, 37],
    ],
    align: [6, 26, 46],
  },
]

const FORMAT_M: readonly number[] = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0,
]

const VERSION_INFO: Record<number, number> = {
  7: 0x07c94,
  8: 0x085bc,
  9: 0x09a99,
}

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255]
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1])
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1)
    const factor = GF_EXP[i]
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], factor)
    }
    poly = next
  }
  return poly
}

function rsRemainder(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGenerator(ecLen)
  const rem = new Uint8Array(ecLen)
  for (const byte of data) {
    const factor = byte ^ rem[0]
    rem.copyWithin(0, 1)
    rem[ecLen - 1] = 0
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i += 1) {
        rem[i] ^= gfMul(gen[i + 1], factor)
      }
    }
  }
  return rem
}

function totalDataWords(spec: VersionSpec): number {
  let sum = 0
  for (const [count, words] of spec.blocks) sum += count * words
  return sum
}

function encodeCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const capacity = totalDataWords(spec)
  const bits: number[] = []
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1)
  }

  pushBits(0b0100, 4)
  pushBits(bytes.length, 8)
  for (const b of bytes) pushBits(b, 8)

  const maxBits = capacity * 8
  const terminator = Math.min(4, maxBits - bits.length)
  pushBits(0, terminator)
  while (bits.length % 8 !== 0) bits.push(0)

  const data = new Uint8Array(capacity)
  let idx = 0
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j]
    data[idx++] = byte
  }
  const pads = [0xec, 0x11]
  let padIdx = 0
  while (idx < capacity) {
    data[idx++] = pads[padIdx++ & 1]
  }

  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  let offset = 0
  for (const [count, words] of spec.blocks) {
    for (let i = 0; i < count; i += 1) {
      const slice = data.slice(offset, offset + words)
      offset += words
      dataBlocks.push(slice)
      ecBlocks.push(rsRemainder(slice, spec.ecPerBlock))
    }
  }

  const out: number[] = []
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length))
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) out.push(block[i])
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const block of ecBlocks) out.push(block[i])
  }
  return Uint8Array.from(out)
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0
    case 1:
      return r % 2 === 0
    case 2:
      return c % 3 === 0
    case 3:
      return (r + c) % 3 === 0
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
  }
}

function penaltyScore(grid: Uint8Array, size: number): number {
  let score = 0
  const at = (r: number, c: number) => grid[r * size + c]

  for (let r = 0; r < size; r += 1) {
    let run = 1
    for (let c = 1; c < size; c += 1) {
      if (at(r, c) === at(r, c - 1)) {
        run += 1
        if (run === 5) score += 3
        else if (run > 5) score += 1
      } else {
        run = 1
      }
    }
  }
  for (let c = 0; c < size; c += 1) {
    let run = 1
    for (let r = 1; r < size; r += 1) {
      if (at(r, c) === at(r - 1, c)) {
        run += 1
        if (run === 5) score += 3
        else if (run > 5) score += 1
      } else {
        run = 1
      }
    }
  }

  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = at(r, c)
      if (v === at(r, c + 1) && v === at(r + 1, c) && v === at(r + 1, c + 1)) score += 3
    }
  }

  let dark = 0
  for (let i = 0; i < grid.length; i += 1) dark += grid[i]
  const pct = (dark * 100) / grid.length
  score += Math.floor(Math.abs(pct - 50) / 5) * 10
  return score
}

function buildMatrix(spec: VersionSpec, codewords: Uint8Array): { size: number; grid: Uint8Array } {
  const size = spec.version * 4 + 17
  const base = new Uint8Array(size * size)
  const reserved = new Uint8Array(size * size)

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return
    base[r * size + c] = dark ? 1 : 0
    reserved[r * size + c] = 1
  }

  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
        const border = dr === 0 || dr === 6 || dc === 0 || dc === 6
        const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
        setFn(top + dr, left + dc, inside && (border || core))
      }
    }
  }
  placeFinder(0, 0)
  placeFinder(0, size - 7)
  placeFinder(size - 7, 0)

  for (let i = 8; i < size - 8; i += 1) {
    setFn(6, i, i % 2 === 0)
    setFn(i, 6, i % 2 === 0)
  }

  for (const cr of spec.align) {
    for (const cc of spec.align) {
      const overlapsFinder =
        (cr < 9 && cc < 9) || (cr < 9 && cc >= size - 8) || (cr >= size - 8 && cc < 9)
      if (overlapsFinder) continue
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc))
          setFn(cr + dr, cc + dc, dist === 0 || dist === 2)
        }
      }
    }
  }

  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      setFn(8, i, false)
      setFn(i, 8, false)
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFn(8, size - 1 - i, false)
    setFn(size - 1 - i, 8, false)
  }
  setFn(size - 8, 8, true)

  const vInfo = VERSION_INFO[spec.version]
  if (vInfo !== undefined) {
    for (let i = 0; i < 18; i += 1) {
      const bit = ((vInfo >>> i) & 1) === 1
      const a = Math.floor(i / 3)
      const b = size - 11 + (i % 3)
      setFn(a, b, bit)
      setFn(b, a, bit)
    }
  }

  let bitIdx = 0
  const totalBits = codewords.length * 8
  let upward = true
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step
      for (let dc = 0; dc < 2; dc += 1) {
        const c = right - dc
        if (reserved[r * size + c]) continue
        let bit = 0
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1
          bitIdx += 1
        }
        base[r * size + c] = bit
      }
    }
    upward = !upward
  }

  let bestGrid = base
  let bestScore = Number.POSITIVE_INFINITY

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = base.slice()
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!reserved[r * size + c] && maskBit(mask, r, c)) {
          candidate[r * size + c] ^= 1
        }
      }
    }

    const fmt = FORMAT_M[mask]
    const setFmt = (r: number, c: number, bitIndex: number) => {
      candidate[r * size + c] = (fmt >>> bitIndex) & 1
    }
    const c1: readonly (readonly [number, number])[] = [
      [8, 0],
      [8, 1],
      [8, 2],
      [8, 3],
      [8, 4],
      [8, 5],
      [8, 7],
      [8, 8],
      [7, 8],
      [5, 8],
      [4, 8],
      [3, 8],
      [2, 8],
      [1, 8],
      [0, 8],
    ]
    const c2: readonly (readonly [number, number])[] = [
      [size - 1, 8],
      [size - 2, 8],
      [size - 3, 8],
      [size - 4, 8],
      [size - 5, 8],
      [size - 6, 8],
      [size - 7, 8],
      [8, size - 8],
      [8, size - 7],
      [8, size - 6],
      [8, size - 5],
      [8, size - 4],
      [8, size - 3],
      [8, size - 2],
      [8, size - 1],
    ]
    for (let i = 0; i < 15; i += 1) {
      const bitIndex = 14 - i
      setFmt(c1[i][0], c1[i][1], bitIndex)
      setFmt(c2[i][0], c2[i][1], bitIndex)
    }

    const score = penaltyScore(candidate, size)
    if (score < bestScore) {
      bestScore = score
      bestGrid = candidate
    }
  }

  return { size, grid: bestGrid }
}

export type QrCode = {
  viewSize: number
  path: string
}

export function makeQrSvg(text: string, quietZone = 3): QrCode | null {
  const bytes = new TextEncoder().encode(text)
  const spec = VERSIONS.find((candidate) => totalDataWords(candidate) >= bytes.length + 2)
  if (!spec) return null

  const codewords = encodeCodewords(bytes, spec)
  const { size, grid } = buildMatrix(spec, codewords)

  const parts: string[] = []
  for (let r = 0; r < size; r += 1) {
    let c = 0
    while (c < size) {
      if (!grid[r * size + c]) {
        c += 1
        continue
      }
      const start = c
      while (c < size && grid[r * size + c]) c += 1
      const width = c - start
      parts.push(`M${start + quietZone} ${r + quietZone}h${width}v1h-${width}z`)
    }
  }

  return {
    viewSize: size + quietZone * 2,
    path: parts.join(''),
  }
}
