import { decompress as zstdDecompressLib } from 'fzstd'
import {
  KRP_CURRENT_VERSION,
  KRP_FRAME_SIZE,
  KRP_FRAME_SIZE_V1,
  KRP_FRAMETYPE_DELTA,
  KRP_FRAMETYPE_EVENT,
  KRP_FRAMETYPE_KEYFRAME,
  KRP_HEADER_SIZE,
  KRP_MAGIC,
  KRP_MASK_BLOCKS,
  KrpzError,
  type KrpzEntvars,
  type KrpzFrame,
  type KrpzGlbvars,
  type KrpzHeader,
  type KrpzUsercmd,
  type KrpzV3f
} from './KrpzTypes'

export type KrpzSections = {
  header: KrpzHeader
  types: Uint8Array
  flags: Uint8Array
  data: Uint8Array
  events: Uint8Array
  numFrames: number
  colSizes: number[]
}

const readV3f = (view: DataView, offset: number): KrpzV3f => ({
  x: view.getFloat32(offset, true),
  y: view.getFloat32(offset + 4, true),
  z: view.getFloat32(offset + 8, true)
})

const readFixedString = (bytes: Uint8Array, offset: number, length: number): string => {
  let end = offset
  const limit = offset + length
  while (end < limit && bytes[end] !== 0) {
    end++
  }
  return new TextDecoder().decode(bytes.subarray(offset, end))
}

// As in the API, invalid optional metadata does not invalidate a run.
const readCommunity = (field: Uint8Array): string | null => {
  const end = field.indexOf(0)
  if (end <= 0) return null
  try {
    const name = new TextDecoder('utf-8', { fatal: true }).decode(field.subarray(0, end))
    return /[\x00-\x1f\x7f-\x9f]/.test(name) ? null : name.trim() || null
  } catch {
    return null
  }
}

export const parseHeader = (bytes: Uint8Array): KrpzHeader | null => {
  if (bytes.length < KRP_HEADER_SIZE) {
    return null
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  const version = view.getBigUint64(8, true)
  return {
    magic: view.getBigUint64(0, true),
    version,
    playerName: readFixedString(bytes, 16, 32),
    playerSteamid: readFixedString(bytes, 48, 35),
    mapName: readFixedString(bytes, 83, 64),
    mapChecksum: view.getUint32(147, true),
    runCheckpoints: view.getUint32(151, true),
    runTeleports: view.getUint32(155, true),
    timestamp: view.getBigUint64(159, true),
    serverIp: view.getUint32(167, true),
    serverPort: view.getUint16(171, true),
    sizeTypes: view.getUint32(173, true),
    sizeFlags: view.getUint32(177, true),
    sizeData: view.getUint32(181, true),
    sizeEvents: view.getUint32(185, true),
    communityName: version === 2n ? readCommunity(bytes.subarray(189, 213)) : null,
    runTimeMs: version === 2n ? view.getUint32(213, true) || null : null
  }
}

export const validateHeader = (bytes: Uint8Array): KrpzError => {
  const header = parseHeader(bytes)
  if (!header) {
    return KrpzError.Truncated
  }
  if (header.magic !== KRP_MAGIC) {
    return KrpzError.BadMagic
  }
  if (header.version !== 1n && header.version !== KRP_CURRENT_VERSION) {
    return KrpzError.BadVersion
  }
  return KrpzError.Ok
}

export const parseFrameBytes = (frameBytes: Uint8Array): KrpzFrame => {
  const view = new DataView(frameBytes.buffer, frameBytes.byteOffset, frameBytes.byteLength)

  const cmd: KrpzUsercmd = {
    lerpMsec: view.getInt16(0, true),
    msec: view.getUint8(2),
    viewangles: readV3f(view, 3),
    forwardmove: view.getFloat32(15, true),
    sidemove: view.getFloat32(19, true),
    upmove: view.getFloat32(23, true),
    lightlevel: view.getUint8(27),
    buttons: view.getUint16(28, true),
    impulse: view.getUint8(30),
    weaponselect: view.getUint8(31),
    impactIndex: view.getInt32(32, true),
    impactPosition: readV3f(view, 36)
  }

  const vars: KrpzEntvars = {
    origin: readV3f(view, 48),
    velocity: readV3f(view, 60),
    vAngle: readV3f(view, 72),
    fixangle: view.getInt32(84, true),
    movetype: view.getInt32(88, true),
    flags: view.getInt32(92, true),
    button: view.getInt32(96, true),
    oldbuttons: view.getInt32(100, true),
    fuser2: view.getFloat32(104, true)
  }

  const glb: KrpzGlbvars = {
    frametime: view.getFloat32(108, true),
    gametime: view.byteLength === KRP_FRAME_SIZE ? view.getFloat32(112, true) : 0,
    realtime: view.byteLength === KRP_FRAME_SIZE ? view.getBigUint64(116, true) : 0n
  }

  return { cmd, vars, glb }
}

export const mapSections = (body: Uint8Array): { sections: KrpzSections | null; error: KrpzError } => {
  const headerError = validateHeader(body)
  if (headerError !== KrpzError.Ok) {
    return { sections: null, error: headerError }
  }

  const header = parseHeader(body)!
  const total =
    KRP_HEADER_SIZE + header.sizeTypes + header.sizeFlags + header.sizeData + header.sizeEvents

  if (total > body.length) {
    return { sections: null, error: KrpzError.Truncated }
  }

  if (header.sizeFlags % (KRP_MASK_BLOCKS * 8) !== 0) {
    return { sections: null, error: KrpzError.CorruptSections }
  }

  const typesOffset = KRP_HEADER_SIZE
  const flagsOffset = typesOffset + header.sizeTypes
  const dataOffset = flagsOffset + header.sizeFlags
  const eventsOffset = dataOffset + header.sizeData

  const types = body.subarray(typesOffset, flagsOffset)
  const flags = body.subarray(flagsOffset, dataOffset)
  const data = body.subarray(dataOffset, eventsOffset)
  const events = body.subarray(eventsOffset, eventsOffset + header.sizeEvents)

  const blockStreamSize = header.sizeFlags / KRP_MASK_BLOCKS
  const numFrames = blockStreamSize / 8

  if (header.sizeTypes === 0 || types[0] !== KRP_FRAMETYPE_KEYFRAME) {
    return { sections: null, error: KrpzError.FirstFrameNotKeyframe }
  }

  const frameSize = header.version === 1n ? KRP_FRAME_SIZE_V1 : KRP_FRAME_SIZE
  const colSizes = new Array<number>(frameSize).fill(0)
  let rows = 0
  let eventCount = 0

  for (let t = 0; t < header.sizeTypes; t++) {
    const type = types[t]
    if (type === KRP_FRAMETYPE_EVENT) {
      eventCount++
      continue
    }
    if (type !== KRP_FRAMETYPE_DELTA && type !== KRP_FRAMETYPE_KEYFRAME) {
      return { sections: null, error: KrpzError.CorruptSections }
    }
    if (rows >= numFrames) {
      return { sections: null, error: KrpzError.CorruptSections }
    }

    for (let block = 0; block < KRP_MASK_BLOCKS; block++) {
      const blockOffset = block * blockStreamSize + rows * 8
      const blockVal = new DataView(flags.buffer, flags.byteOffset + blockOffset, 8).getBigUint64(0, true)

      for (let bit = 0; bit < 64; bit++) {
        const idx = block * 64 + bit
        if (idx < frameSize && (blockVal & (1n << BigInt(bit))) !== 0n) {
          colSizes[idx]++
        }
      }
    }
    rows++
  }

  if (rows !== numFrames) {
    return { sections: null, error: KrpzError.CorruptSections }
  }
  if (eventCount !== header.sizeEvents) {
    return { sections: null, error: KrpzError.CorruptSections }
  }

  let totalData = 0
  for (let i = 0; i < frameSize; i++) {
    totalData += colSizes[i]
  }
  if (totalData !== header.sizeData) {
    return { sections: null, error: KrpzError.CorruptSections }
  }

  return {
    sections: {
      header,
      types,
      flags,
      data,
      events,
      numFrames,
      colSizes
    },
    error: KrpzError.Ok
  }
}

export type KrpzRecord = {
  index: number
  type: number
  frame: KrpzFrame | null
  event: number | null
}

export const forEachRecord = (sections: KrpzSections, onRecord: (record: KrpzRecord) => void): KrpzError => {
  const blockStreamSize = sections.header.sizeFlags / KRP_MASK_BLOCKS
  const frameSize = sections.colSizes.length
  const colCursors = new Array<number>(frameSize).fill(0)
  for (let i = 1; i < frameSize; i++) {
    colCursors[i] = colCursors[i - 1] + sections.colSizes[i - 1]
  }

  const frameBytes = new Uint8Array(frameSize)
  let eventOffset = 0
  let row = 0

  for (let t = 0; t < sections.header.sizeTypes; t++) {
    const type = sections.types[t]

    if (type === KRP_FRAMETYPE_EVENT) {
      onRecord({
        index: t,
        type,
        frame: null,
        event: sections.events[eventOffset++]
      })
      continue
    }

    for (let block = 0; block < KRP_MASK_BLOCKS; block++) {
      const blockOffset = block * blockStreamSize + row * 8
      const blockVal = new DataView(sections.flags.buffer, sections.flags.byteOffset + blockOffset, 8).getBigUint64(
        0,
        true
      )

      for (let bit = 0; bit < 64; bit++) {
        if ((blockVal & (1n << BigInt(bit))) === 0n) {
          continue
        }

        const idx = block * 64 + bit
        if (idx >= frameSize) {
          continue
        }

        const dataByte = sections.data[colCursors[idx]++]
        if (type === KRP_FRAMETYPE_KEYFRAME) {
          frameBytes[idx] = dataByte
        } else {
          frameBytes[idx] ^= dataByte
        }
      }
    }

    row++
    onRecord({
      index: t,
      type,
      frame: parseFrameBytes(frameBytes),
      event: null
    })
  }

  return KrpzError.Ok
}

export const parseRowMajor = (bytes: Uint8Array): { frames: KrpzFrame[]; header: KrpzHeader | null; error: KrpzError } => {
  const headerError = validateHeader(bytes)
  if (headerError !== KrpzError.Ok) {
    return { frames: [], header: null, error: headerError }
  }

  const header = parseHeader(bytes)!
  const frames: KrpzFrame[] = []
  const frameSize = header.version === 1n ? KRP_FRAME_SIZE_V1 : KRP_FRAME_SIZE
  const frameBytes = new Uint8Array(frameSize)
  let offset = KRP_HEADER_SIZE
  let firstFrame = true

  while (offset < bytes.length) {
    const type = bytes[offset++]

    if (type === KRP_FRAMETYPE_EVENT) {
      if (offset >= bytes.length) {
        return { frames, header, error: KrpzError.Truncated }
      }
      offset++
      continue
    }

    if (type !== KRP_FRAMETYPE_DELTA && type !== KRP_FRAMETYPE_KEYFRAME) {
      return { frames, header, error: KrpzError.CorruptSections }
    }

    if (firstFrame && type !== KRP_FRAMETYPE_KEYFRAME) {
      return { frames, header, error: KrpzError.FirstFrameNotKeyframe }
    }
    firstFrame = false

    if (offset + 16 > bytes.length) {
      return { frames, header, error: KrpzError.Truncated }
    }

    const mask = bytes.subarray(offset, offset + 16)
    offset += 16

    for (let i = 0; i < frameSize; i++) {
      const block = Math.floor(i / 8)
      const bit = i % 8
      if (mask[block] & (1 << bit)) {
        if (offset >= bytes.length) {
          return { frames, header, error: KrpzError.Truncated }
        }
        const dataByte = bytes[offset++]
        if (type === KRP_FRAMETYPE_KEYFRAME) {
          frameBytes[i] = dataByte
        } else {
          frameBytes[i] ^= dataByte
        }
      }
    }

    frames.push(parseFrameBytes(frameBytes))
  }

  return { frames, header, error: KrpzError.Ok }
}

export const isZstdCompressed = (bytes: Uint8Array): boolean =>
  bytes.length >= 4 && bytes[0] === 0x28 && bytes[1] === 0xb5 && bytes[2] === 0x2f && bytes[3] === 0xfd

export const zstdDecompress = (src: Uint8Array): { body: Uint8Array | null; error: KrpzError } => {
  try {
    return { body: zstdDecompressLib(src), error: KrpzError.Ok }
  } catch {
    return { body: null, error: KrpzError.ZstdError }
  }
}

const decodeColumnarBody = (body: Uint8Array): {
  frames: KrpzFrame[]
  header: KrpzHeader | null
  error: KrpzError
} => {
  const { sections, error: merr } = mapSections(body)
  if (merr !== KrpzError.Ok || !sections) {
    return { frames: [], header: sections?.header ?? parseHeader(body), error: merr }
  }

  const frames: KrpzFrame[] = []
  const ferr = forEachRecord(sections, (record) => {
    if (record.frame) {
      frames.push(record.frame)
    }
  })

  if (ferr !== KrpzError.Ok) {
    return { frames: [], header: sections.header, error: ferr }
  }

  return { frames, header: sections.header, error: KrpzError.Ok }
}

export const decodeKrpzFile = (fileBytes: Uint8Array): {
  frames: KrpzFrame[]
  header: KrpzHeader | null
  error: KrpzError
} => {
  if (isZstdCompressed(fileBytes)) {
    const { body, error: zerr } = zstdDecompress(fileBytes)
    if (zerr !== KrpzError.Ok || !body) {
      return { frames: [], header: null, error: zerr }
    }
    return decodeColumnarBody(body)
  }

  const headerError = validateHeader(fileBytes)
  if (headerError !== KrpzError.Ok) {
    return { frames: [], header: parseHeader(fileBytes), error: headerError }
  }

  const header = parseHeader(fileBytes)!
  if (header.sizeTypes === 0) {
    return parseRowMajor(fileBytes)
  }

  return decodeColumnarBody(fileBytes)
}
