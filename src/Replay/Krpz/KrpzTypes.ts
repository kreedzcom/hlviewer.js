export const KRP_MAGIC = 0x4b52502146494c45n
export const KRP_CURRENT_VERSION = 2n
export const KRP_HEADER_SIZE = 256
export const KRP_FRAME_SIZE_V1 = 112
export const KRP_FRAME_SIZE = 124
export const KRP_MASK_SIZE = 16
export const KRP_MASK_BLOCKS = 2

export const KRP_FRAMETYPE_EVENT = 0
export const KRP_FRAMETYPE_DELTA = 1
export const KRP_FRAMETYPE_KEYFRAME = 2

export const KRP_EVENT_CHECKPOINT = 0
export const KRP_EVENT_GOCHECK = 1

export const IN_JUMP = 1 << 1
export const IN_DUCK = 1 << 2
export const FL_ONGROUND = Math.trunc(1)

export const KRP_USERCMD_VIEWANGLES = 3
export const KRP_ENTVARS_ORIGIN = 48
export const KRP_ENTVARS_V_ANGLE = 72
export const KRP_ENTVARS_FLAGS = 92
export const KRP_ENTVARS_BUTTON = 96
export const KRP_ENTVARS_OLDBUTTONS = 100
export const KRP_GLB_FRAMETIME = 108

export type KrpzV3f = { x: number; y: number; z: number }

export type KrpzUsercmd = {
  lerpMsec: number
  msec: number
  viewangles: KrpzV3f
  forwardmove: number
  sidemove: number
  upmove: number
  lightlevel: number
  buttons: number
  impulse: number
  weaponselect: number
  impactIndex: number
  impactPosition: KrpzV3f
}

export type KrpzEntvars = {
  origin: KrpzV3f
  velocity: KrpzV3f
  vAngle: KrpzV3f
  fixangle: number
  movetype: number
  flags: number
  button: number
  oldbuttons: number
  fuser2: number
}

export type KrpzGlbvars = {
  frametime: number
  gametime: number
  realtime: bigint
}

export type KrpzFrame = {
  cmd: KrpzUsercmd
  vars: KrpzEntvars
  glb: KrpzGlbvars
}

export type KrpzHeader = {
  magic: bigint
  version: bigint
  playerName: string
  playerSteamid: string
  mapName: string
  mapChecksum: number
  runCheckpoints: number
  runTeleports: number
  timestamp: bigint
  serverIp: number
  serverPort: number
  sizeTypes: number
  sizeFlags: number
  sizeData: number
  sizeEvents: number
  communityName: string | null
  runTimeMs: number | null
}

export enum KrpzError {
  Ok = 0,
  BadMagic = 1,
  BadVersion = 2,
  Truncated = 3,
  CorruptSections = 4,
  FirstFrameNotKeyframe = 5,
  ZstdError = 6
}

export type KrpzCameraMode = 'pov' | 'entity'
