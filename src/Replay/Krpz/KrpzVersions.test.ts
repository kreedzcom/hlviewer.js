import { zstdDecompressSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { decodeKrpzFile, forEachRecord, mapSections } from './KrpzCodec'
import { KrpzReplay } from './KrpzReplay'
import { KrpzError } from './KrpzTypes'

// Synthetic cs16kz C++ codec fixture (60eb6ba2). Only the clocks change in the delta.
const native = Buffer.from(
  'KLUv/WCnAPUCABQERUxJRiFQUksCAAEEAAAAIAAAAIEAAABmaXh0dXJlqGECAAAB/zcAAAAKCtcjPACuAEeAAT9AEEIrDwAAAAAAAAELAJ6bwCehM2WAB3CuBiAMY2iGTSBh514FBZA=',
  'base64'
)

it('reconstructs both clocks across events without changing playback duration', () => {
  const { header, frames, error } = decodeKrpzFile(native)
  expect(error).toBe(KrpzError.Ok)
  expect(header).toMatchObject({ communityName: 'fixture', runTimeMs: 25000 })
  expect(frames.map(f => f.glb.gametime)).toEqual([1, Math.fround(1.01)])
  expect(frames.map(f => f.glb.realtime)).toEqual([1000000n, 1010000n])
  const { sections } = mapSections(zstdDecompressSync(native))
  const records: string[] = []
  forEachRecord(sections!, r => records.push(r.frame ? 'frame' : 'event' + r.event))
  expect(records).toEqual(['frame', 'event0', 'event1', 'frame'])
  for (const mode of ['pov', 'entity'] as const) {
    expect(KrpzReplay.parse(Uint8Array.from(native).buffer, mode).length).toBeCloseTo(0.02)
  }
})

it.each([1, 2])('reads consecutive raw v%i keyframes and ignores unused mask bits', version => {
  const header = zstdDecompressSync(native).subarray(0, 256)
  header.writeBigUInt64LE(BigInt(version), 8)
  header.fill(0, 173, 189)
  header.fill(0, 213)
  const key = Buffer.concat([Buffer.of(2), Buffer.alloc(16, 255), Buffer.alloc(version === 1 ? 112 : 124)])
  const second = Buffer.from(key)
  second.writeFloatLE(42, 17 + 48)
  if (version === 2) key.writeBigUInt64LE(0xf000000000000001n, 17 + 116)
  const raw = Buffer.concat([header, key, second])
  const result = decodeKrpzFile(raw)
  expect(result.frames.map(f => f.vars.origin.x)).toEqual([0, 42])
  expect(result.frames.map(f => f.glb.realtime)).toEqual([version === 1 ? 0n : 0xf000000000000001n, 0n])
  expect(result.header?.communityName).toBe(version === 1 ? null : 'fixture')
  expect(result.header?.runTimeMs).toBeNull()
  expect(decodeKrpzFile(raw.subarray(0, -1)).error).toBe(KrpzError.Truncated)
})

it('rejects damaged native bodies', () => {
  const body = zstdDecompressSync(native)
  expect(decodeKrpzFile(body.subarray(0, -1)).error).toBe(KrpzError.Truncated)
  body.writeUInt32LE(128, 181)
  expect(decodeKrpzFile(body).error).toBe(KrpzError.CorruptSections)
  body[0] ^= 1
  expect(decodeKrpzFile(body).error).toBe(KrpzError.BadMagic)
})
