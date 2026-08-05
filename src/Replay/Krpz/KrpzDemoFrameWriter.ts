const DEMO_NETMSG_SKIP = 436

export type DemoCamera = {
  position: [number, number, number]
  orientation: [number, number, number]
}

export type DemoSoundFrame = {
  time: number
  tick: number
  sample: string
  channel: number
  volume: number
}

export class BinaryWriter {
  private readonly chunks: Uint8Array[] = []
  private length = 0

  private append(bytes: Uint8Array) {
    this.chunks.push(bytes)
    this.length += bytes.length
  }

  writeU8(value: number) {
    this.append(new Uint8Array([value & 0xff]))
  }

  writeI32(value: number) {
    const buf = new ArrayBuffer(4)
    new DataView(buf).setInt32(0, value, true)
    this.append(new Uint8Array(buf))
  }

  writeU32(value: number) {
    const buf = new ArrayBuffer(4)
    new DataView(buf).setUint32(0, value, true)
    this.append(new Uint8Array(buf))
  }

  writeF32(value: number) {
    const buf = new ArrayBuffer(4)
    new DataView(buf).setFloat32(0, value, true)
    this.append(new Uint8Array(buf))
  }

  writeZeros(count: number) {
    this.append(new Uint8Array(count))
  }

  writeNstr(value: string, length: number) {
    const bytes = new Uint8Array(length)
    const encoded = new TextEncoder().encode(value)
    bytes.set(encoded.subarray(0, Math.min(encoded.length, length - 1)))
    this.append(bytes)
  }

  toUint8Array(): Uint8Array {
    const out = new Uint8Array(this.length)
    let offset = 0
    for (const chunk of this.chunks) {
      out.set(chunk, offset)
      offset += chunk.length
    }
    return out
  }
}

export const writeNetMsgFrame = (time: number, tick: number, camera: DemoCamera): Uint8Array => {
  const writer = new BinaryWriter()
  writer.writeU8(0)
  writer.writeF32(time)
  writer.writeU32(tick)
  writer.writeU32(0)
  writer.writeF32(camera.position[0])
  writer.writeF32(camera.position[1])
  writer.writeF32(camera.position[2])
  writer.writeF32(camera.orientation[0])
  writer.writeF32(camera.orientation[1])
  writer.writeF32(camera.orientation[2])
  writer.writeZeros(DEMO_NETMSG_SKIP)
  writer.writeU32(0)
  return writer.toUint8Array()
}

export const writeSoundFrame = (sound: DemoSoundFrame): Uint8Array => {
  const writer = new BinaryWriter()
  writer.writeU8(8)
  writer.writeF32(sound.time)
  writer.writeU32(sound.tick)
  writer.writeI32(sound.channel)
  writer.writeU32(64)
  writer.writeNstr(sound.sample, 64)
  writer.writeF32(1)
  writer.writeF32(sound.volume)
  writer.writeU32(0)
  writer.writeI32(100)
  return writer.toUint8Array()
}

export const concatFrames = (frames: Uint8Array[]): Uint8Array => {
  let total = 0
  for (const frame of frames) {
    total += frame.length
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const frame of frames) {
    out.set(frame, offset)
    offset += frame.length
  }
  return out
}
