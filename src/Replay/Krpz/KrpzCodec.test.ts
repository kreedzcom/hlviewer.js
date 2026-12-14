import { describe, expect, it } from 'vitest'
import { zstdCompressSync } from 'node:zlib'
import {
  decodeKrpzFile,
  isZstdCompressed,
  mapSections,
  parseFrameBytes,
  parseRowMajor,
  validateHeader
} from './KrpzCodec'
import { KrpzReplay } from './KrpzReplay'
import { Replay } from '../Replay'
import {
  KRP_FRAME_SIZE_V1 as KRP_FRAME_SIZE,
  KRP_FRAMETYPE_DELTA,
  KRP_FRAMETYPE_KEYFRAME,
  KRP_HEADER_SIZE,
  KRP_MAGIC,
  KrpzError
} from './KrpzTypes'

const writeHeader = (mapName: string): Uint8Array => {
  const header = new Uint8Array(KRP_HEADER_SIZE)
  const view = new DataView(header.buffer)
  view.setBigUint64(0, KRP_MAGIC, true)
  view.setBigUint64(8, 1n, true)
  const mapBytes = new TextEncoder().encode(mapName)
  header.set(mapBytes.subarray(0, Math.min(mapBytes.length, 63)), 83)
  return header
}

const frameToBytes = (originX: number, originY: number, originZ: number, frametime = 0.01): Uint8Array => {
  const frame = new Uint8Array(KRP_FRAME_SIZE)
  const view = new DataView(frame.buffer)
  view.setFloat32(48, originX, true)
  view.setFloat32(52, originY, true)
  view.setFloat32(56, originZ, true)
  view.setFloat32(3, 0, true)
  view.setFloat32(7, 90, true)
  view.setFloat32(11, 0, true)
  view.setFloat32(72, 0, true)
  view.setFloat32(76, 90, true)
  view.setFloat32(80, 0, true)
  view.setFloat32(108, frametime, true)
  return frame
}

const writeKeyframe = (frame: Uint8Array): Uint8Array => {
  const mask = new Uint8Array(16)
  for (let i = 0; i < KRP_FRAME_SIZE; i++) {
    mask[Math.floor(i / 8)] |= 1 << (i % 8)
  }

  const out = new Uint8Array(1 + 16 + KRP_FRAME_SIZE)
  out[0] = KRP_FRAMETYPE_KEYFRAME
  out.set(mask, 1)
  out.set(frame, 17)
  return out
}

const writeDelta = (prev: Uint8Array, next: Uint8Array): Uint8Array | null => {
  const mask = new Uint8Array(16)
  const diffs: number[] = []

  for (let i = 0; i < KRP_FRAME_SIZE; i++) {
    const diff = prev[i] ^ next[i]
    if (diff !== 0) {
      mask[Math.floor(i / 8)] |= 1 << (i % 8)
      diffs.push(diff)
    }
  }

  if (diffs.length === 0) {
    return null
  }

  const out = new Uint8Array(1 + 16 + diffs.length)
  out[0] = KRP_FRAMETYPE_DELTA
  out.set(mask, 1)
  for (let i = 0; i < diffs.length; i++) {
    out[17 + i] = diffs[i]
  }
  return out
}

const buildRowMajorBody = (mapName: string, frames: Uint8Array[]): Uint8Array => {
  const parts: Uint8Array[] = [writeHeader(mapName)]
  let prev = frames[0]
  parts.push(writeKeyframe(prev))

  for (let i = 1; i < frames.length; i++) {
    const delta = writeDelta(prev, frames[i])
    if (delta) {
      parts.push(delta)
    }
    prev = frames[i]
  }

  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

const buildColumnarBody = (mapName: string, frame: Uint8Array): Uint8Array => {
  const header = writeHeader(mapName)
  const view = new DataView(header.buffer)
  view.setUint32(173, 1, true)
  view.setUint32(177, 16, true)
  view.setUint32(181, KRP_FRAME_SIZE, true)
  view.setUint32(185, 0, true)

  const types = new Uint8Array([KRP_FRAMETYPE_KEYFRAME])
  const mask = new Uint8Array(16)
  for (let i = 0; i < KRP_FRAME_SIZE; i++) {
    mask[Math.floor(i / 8)] |= 1 << (i % 8)
  }

  const body = new Uint8Array(KRP_HEADER_SIZE + 1 + 16 + KRP_FRAME_SIZE)
  body.set(header, 0)
  body.set(types, KRP_HEADER_SIZE)
  body.set(mask, KRP_HEADER_SIZE + 1)
  body.set(frame, KRP_HEADER_SIZE + 1 + 16)
  return body
}

describe('KRPZ codec', () => {
  it('validates header magic and version', () => {
    const body = buildRowMajorBody('kz_longjumps2', [frameToBytes(100, 200, 50)])

    expect(validateHeader(body)).toBe(KrpzError.Ok)
  })

  it('parses row-major keyframe and delta frames', () => {
    const frame1 = frameToBytes(100, 200, 50)
    const frame2 = frameToBytes(110, 210, 50)
    const body = buildRowMajorBody('kz_test', [frame1, frame2])

    const result = parseRowMajor(body)

    expect(result.error).toBe(KrpzError.Ok)
    expect(result.frames).toHaveLength(2)
    expect(result.frames[0].vars.origin.x).toBeCloseTo(100)
    expect(result.frames[1].vars.origin.x).toBeCloseTo(110)
  })

  it('rejects row-major body in mapSections', () => {
    const body = buildRowMajorBody('kz_column', [frameToBytes(1, 2, 3)])
    const { error } = mapSections(body)

    expect(error).toBe(KrpzError.FirstFrameNotKeyframe)
  })

  it('builds demo-compatible replay chunks from row-major body', () => {
    const body = buildRowMajorBody('kz_demo', [frameToBytes(0, 0, 64), frameToBytes(10, 0, 64)])
    const replay = KrpzReplay.parse(body.buffer)

    expect(replay.length).toBeGreaterThan(0)
    expect(replay.maps[0].name).toBe('kz_demo')
    expect(replay.maps[0].chunks.length).toBeGreaterThan(0)

    const chunk = replay.maps[0].chunks[0]
    expect(chunk.reader).not.toBeNull()

    const frame = Replay.readFrame(chunk.reader!, replay.deltaDecoders, replay.customMessages)
    expect(frame.camera.position[0]).toBeCloseTo(0)
    expect(frame.camera.position[2]).toBeCloseTo(64 + 17)
    expect(frame.camera.orientation[1]).toBeCloseTo(90)
  })
})

describe('parseFrameBytes', () => {
  it('reads origin and viewangles from raw frame bytes', () => {
    const bytes = frameToBytes(12, 34, 56)
    const frame = parseFrameBytes(bytes)

    expect(frame.vars.origin.x).toBeCloseTo(12)
    expect(frame.vars.origin.y).toBeCloseTo(34)
    expect(frame.vars.origin.z).toBeCloseTo(56)
    expect(frame.cmd.viewangles.y).toBeCloseTo(90)
  })
})

describe('decodeKrpzFile', () => {
  it('decodes uncompressed row-major KRPZ body', () => {
    const body = buildRowMajorBody('kz_raw', [frameToBytes(1, 1, 1)])
    const decoded = decodeKrpzFile(body)

    expect(decoded.error).toBe(KrpzError.Ok)
    expect(decoded.frames).toHaveLength(1)
    expect(decoded.header?.mapName.trim()).toBe('kz_raw')
  })

  it('decodes zstd-compressed columnar krpz files', () => {
    const frame = frameToBytes(42, 43, 44)
    const columnar = buildColumnarBody('kz_zstd', frame)
    const krpz = zstdCompressSync(columnar)

    expect(isZstdCompressed(krpz)).toBe(true)

    const decoded = decodeKrpzFile(krpz)

    expect(decoded.error).toBe(KrpzError.Ok)
    expect(decoded.frames).toHaveLength(1)
    expect(decoded.frames[0].vars.origin.x).toBeCloseTo(42)
    expect(decoded.header?.mapName.trim()).toBe('kz_zstd')
  })

  it('smoke: stream-style fetch headers with zstd krpz payload decode end-to-end', async () => {
    const frame = frameToBytes(10, 20, 30)
    const columnar = buildColumnarBody('kz_smoke', frame)
    const krpz = zstdCompressSync(columnar)

    const response = new Response(krpz, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, no-store',
      },
    })

    expect(response.headers.get('Content-Disposition')).toBe('inline')
    expect(response.headers.get('Cache-Control')).toContain('no-store')

    const decoded = decodeKrpzFile(new Uint8Array(await response.arrayBuffer()))

    expect(decoded.error).toBe(KrpzError.Ok)
    expect(decoded.frames[0].vars.origin.x).toBeCloseTo(10)
    expect(decoded.header?.mapName.trim()).toBe('kz_smoke')
  })
})

// Generated by kreedzcom/cs16kz@40d70868 scripts/contract/make-replays.cpp.
// Each file has an all-ones keyframe mask and one XOR delta. Nub also has two events.
describe('native KRP v2 contract', () => {
  const fixtures = [
    'KLUv/WCfALUCAAQDRUxJRiFQUksCAFNURUFNXzA6MDo4AGt6X2NvbnRyYWN0ACAAAAB9IE4CAf//AQAAEAAAJAAaAAGe5EDmmcRuZgZG5owwlIihFWWCsABNkBcE/gOQ',
    'KLUv/WCjAO0CAIQDRUxJRiFQUksCAFNURUFNXzA6MDo4AGt6X2NvbnRyYWN0AAEEAAAAIAAAAH0AAACoYQIAAAH/AAEPAAhSaJgEIN8MCRoTADIFLcCGaYZJIGHn3oIzQV4Q+A9AAg=='
  ]

  it.each([0, 1])('decodes a run with %i teleports', (teleports) => {
    const result = decodeKrpzFile(Buffer.from(fixtures[teleports], 'base64'))
    expect(result.error).toBe(KrpzError.Ok)
    expect(result.header?.version).toBe(2n)
    expect(result.header?.runTeleports).toBe(teleports)
    expect(result.frames.map(frame => frame.cmd.lerpMsec)).toEqual([0, 1])
  })

  it('rejects unknown versions', () => {
    const bytes = new Uint8Array(KRP_HEADER_SIZE)
    const view = new DataView(bytes.buffer)
    view.setBigUint64(0, KRP_MAGIC, true)
    view.setBigUint64(8, 3n, true)
    expect(validateHeader(bytes)).toBe(KrpzError.BadVersion)
  })
})
