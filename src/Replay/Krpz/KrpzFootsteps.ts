import { FL_ONGROUND, IN_DUCK, IN_JUMP, type KrpzFrame } from './KrpzTypes'
import type { DemoSoundFrame } from './KrpzDemoFrameWriter'

const FOOTSTEP_SAMPLES = ['player/pl_step1.wav', 'player/pl_step3.wav', 'player/pl_step2.wav', 'player/pl_step4.wav']

export type FootstepState = {
  plrSound: number
  stepLeft: boolean
}

export const createFootstepState = (): FootstepState => ({
  plrSound: 0,
  stepLeft: false
})

/** Horizontal speed² between consecutive replay ticks (matches kz_replay_pb.cpp). */
const horizontalSpeedSq = (prev: KrpzFrame, next: KrpzFrame): number => {
  const dx = next.vars.origin.x - prev.vars.origin.x
  const dy = next.vars.origin.y - prev.vars.origin.y
  return dx * dx + dy * dy
}

/**
 * Port of kz_bot_think footstep block + kz_bot_footsteps from kz_replay_pb.cpp:
 *   if (ground && speed > 1.5²) { jump-hold reset; maybe emit step }
 *   plr_sound -= 10
 */
export const maybeFootstepSound = (
  prev: KrpzFrame | null,
  frame: KrpzFrame,
  time: number,
  tick: number,
  state: FootstepState
): DemoSoundFrame | null => {
  if (!prev) {
    return null
  }

  const onGround = (frame.vars.flags & FL_ONGROUND) !== 0
  const jumping = (frame.vars.button & IN_JUMP) !== 0
  const ducking = (frame.vars.button & IN_DUCK) !== 0
  const jumpHeld = (frame.vars.oldbuttons & IN_JUMP) !== 0
  const speedSq = horizontalSpeedSq(prev, frame)

  let sound: DemoSoundFrame | null = null

  if (onGround && speedSq > 1.5 * 1.5) {
    if (jumping && jumpHeld) {
      state.plrSound = 0
    }

    if (state.plrSound <= 0) {
      state.stepLeft = !state.stepLeft
      const sampleIndex = (Math.random() < 0.5 ? 0 : 1) + (state.stepLeft ? 2 : 0)
      state.plrSound = 300

      sound = {
        time,
        tick,
        sample: FOOTSTEP_SAMPLES[sampleIndex],
        channel: 6,
        volume: ducking ? 0.45 : 0.7
      }
    }
  }

  state.plrSound -= 10
  return sound
}

export const KRPZ_FOOTSTEP_SOUND_NAMES = FOOTSTEP_SAMPLES
