import { ReplayChunk } from '../ReplayChunk'
import { ReplayMap } from '../ReplayMap'
import { ReplayState } from '../ReplayState'
import { decodeKrpzFile } from './KrpzCodec'
import { concatFrames, writeNetMsgFrame, writeSoundFrame, type DemoCamera } from './KrpzDemoFrameWriter'
import { createFootstepState, maybeFootstepSound } from './KrpzFootsteps'
import { IN_DUCK, KrpzError, type KrpzCameraMode, type KrpzFrame } from './KrpzTypes'

const CHUNK_DURATION = 10
const STANDING_EYE_OFFSET = 17
const DUCKING_EYE_OFFSET = 12
const ENTITY_FOLLOW_DISTANCE = 96
const ENTITY_FOLLOW_HEIGHT = 24

const normalizeMapName = (mapName: string): string => {
  const trimmed = mapName.trim()
  if (trimmed.toLowerCase().endsWith('.bsp')) {
    return trimmed.slice(0, -4)
  }
  return trimmed
}

const buildCamera = (frame: KrpzFrame, mode: KrpzCameraMode): DemoCamera => {
  const origin = frame.vars.origin
  const ducking = (frame.vars.button & IN_DUCK) !== 0

  if (mode === 'entity') {
    const yawRad = (frame.vars.vAngle.y * Math.PI) / 180
    return {
      position: [
        origin.x - Math.cos(yawRad) * ENTITY_FOLLOW_DISTANCE,
        origin.y - Math.sin(yawRad) * ENTITY_FOLLOW_DISTANCE,
        origin.z + ENTITY_FOLLOW_HEIGHT
      ],
      orientation: [frame.vars.vAngle.x, frame.vars.vAngle.y, frame.vars.vAngle.z]
    }
  }

  const eyeOffset = ducking ? DUCKING_EYE_OFFSET : STANDING_EYE_OFFSET
  return {
    position: [origin.x, origin.y, origin.z + eyeOffset],
    orientation: [frame.cmd.viewangles.x, frame.cmd.viewangles.y, frame.cmd.viewangles.z]
  }
}

export class KrpzReplay {
  static parse(buffer: ArrayBufferLike, cameraMode: KrpzCameraMode = 'pov') {
    const fileBytes = new Uint8Array(buffer)
    const { frames, header, error } = decodeKrpzFile(fileBytes)

    if (error !== KrpzError.Ok || !header) {
      throw new Error(`Failed to parse KRPZ replay (${KrpzError[error] ?? error})`)
    }
    if (frames.length === 0) {
      throw new Error('KRPZ replay contains no frames')
    }

    const mapName = normalizeMapName(header.mapName)
    const map = new ReplayMap(`${mapName}.bsp`)
    const deltaDecoders: Record<string, unknown> = {}
    const customMessages: Record<number, unknown> = {}

    let time = 0
    let tick = 0
    let currentChunk = new ReplayChunk(new ReplayState(), 0)
    map.addChunk(currentChunk)

    const chunkFrameBytes: Uint8Array[] = []
    const footstepState = createFootstepState()
    let prevFrame: KrpzFrame | null = null

    for (const frame of frames) {
      const frametime = frame.glb.frametime > 0 ? frame.glb.frametime : 0.01
      const camera = buildCamera(frame, cameraMode)

      chunkFrameBytes.push(writeNetMsgFrame(time, tick, camera))

      const footstep = maybeFootstepSound(prevFrame, frame, time, tick, footstepState)
      if (footstep) {
        chunkFrameBytes.push(writeSoundFrame(footstep))
      }

      if (currentChunk.startTime + CHUNK_DURATION < time + frametime && chunkFrameBytes.length > 0) {
        const state = new ReplayState()
        state.cameraPos = [...camera.position]
        state.cameraRot = [...camera.orientation]
        currentChunk.state = state
        currentChunk.timeLength = time + frametime - currentChunk.startTime
        currentChunk.setData(concatFrames(chunkFrameBytes))

        chunkFrameBytes.length = 0
        currentChunk = new ReplayChunk(state.clone(), time + frametime)
        map.addChunk(currentChunk)
      }

      time += frametime
      tick++
      prevFrame = frame
    }

    if (chunkFrameBytes.length > 0) {
      const lastCamera = buildCamera(frames[frames.length - 1], cameraMode)
      const state = new ReplayState()
      state.cameraPos = [...lastCamera.position]
      state.cameraRot = [...lastCamera.orientation]
      currentChunk.state = state
      currentChunk.timeLength = Math.max(time - currentChunk.startTime, 0.01)
      currentChunk.setData(concatFrames(chunkFrameBytes))
    }

    return {
      length: time,
      maps: [map],
      deltaDecoders,
      customMessages,
      header,
      playerName: header.playerName
    }
  }
}
