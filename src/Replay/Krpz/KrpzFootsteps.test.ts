import { describe, expect, it, vi } from 'vitest'
import { FL_ONGROUND, IN_JUMP, type KrpzFrame } from './KrpzTypes'
import { createFootstepState, maybeFootstepSound } from './KrpzFootsteps'
import { writeSoundFrame } from './KrpzDemoFrameWriter'
import { Replay } from '../Replay'
import { Reader } from '../../Reader'

const makeFrame = (x: number, y: number, overrides: Partial<KrpzFrame['vars']> = {}): KrpzFrame => ({
  cmd: {
    lerpMsec: 0,
    msec: 10,
    viewangles: { x: 0, y: 90, z: 0 },
    forwardmove: 0,
    sidemove: 0,
    upmove: 0,
    lightlevel: 0,
    buttons: 0,
    impulse: 0,
    weaponselect: 0,
    impactIndex: 0,
    impactPosition: { x: 0, y: 0, z: 0 }
  },
  vars: {
    origin: { x, y, z: 64 },
    velocity: { x: 0, y: 0, z: 0 },
    vAngle: { x: 0, y: 90, z: 0 },
    fixangle: 0,
    movetype: 0,
    flags: FL_ONGROUND,
    button: 0,
    oldbuttons: 0,
    fuser2: 0,
    ...overrides
  },
  glb: { frametime: 0.01, gametime: 0, realtime: 0n }
})

describe('KrpzFootsteps', () => {
  it('matches plugin order: emit then decrement plr_sound', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)

    const state = createFootstepState()
    const prev = makeFrame(0, 0)
    const frame = makeFrame(2, 0)

    const first = maybeFootstepSound(prev, frame, 0, 0, state)
    expect(first?.sample).toBe('player/pl_step2.wav')
    expect(state.plrSound).toBe(290)

    const second = maybeFootstepSound(prev, frame, 0.01, 1, state)
    expect(second).toBeNull()
    expect(state.plrSound).toBe(280)
  })

  it('does not step when horizontal speed is below 1.5 units per tick', () => {
    const state = createFootstepState()
    const prev = makeFrame(0, 0)
    const frame = makeFrame(1, 0)

    const sound = maybeFootstepSound(prev, frame, 0, 0, state)
    expect(sound).toBeNull()
  })

  it('resets cadence when jump is held on ground', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)

    const state = createFootstepState()
    state.plrSound = 200

    const prev = makeFrame(0, 0)
    const frame = makeFrame(2, 0, {
      button: IN_JUMP,
      oldbuttons: IN_JUMP
    })

    const sound = maybeFootstepSound(prev, frame, 0, 0, state)
    expect(sound?.sample).toBe('player/pl_step2.wav')
    expect(state.plrSound).toBe(290)
  })

  it('writes demo sound frames readable by Replay.readFrame', () => {
    const bytes = writeSoundFrame({
      time: 1.5,
      tick: 42,
      sample: 'player/pl_step1.wav',
      channel: 6,
      volume: 0.7
    })

    const reader = new Reader(bytes.buffer)
    const frame = Replay.readFrame(reader, {}, {})

    expect(frame.type).toBe(8)
    expect(frame.sound.sample).toBe('player/pl_step1.wav')
    expect(frame.sound.channel).toBe(6)
    expect(frame.sound.volume).toBeCloseTo(0.7)
    expect(frame.sound.pitch).toBe(100)
  })
})
