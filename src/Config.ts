import type { KrpzCameraMode } from './Replay/Krpz/KrpzTypes'

type ConfigPaths = {
  base: string
  replays: string
  maps: string
  wads: string
  skies: string
  sounds: string
}

type ConfigOptions = {
  paths: ConfigPaths
  replayCameraMode?: KrpzCameraMode
}

export class Config {
  public static init(params: any): Config {
    if (typeof params === 'string') {
      return new Config({
        paths: {
          base: params,
          replays: `${params}/replays`,
          maps: `${params}/maps`,
          wads: `${params}/wads`,
          skies: `${params}/skies`,
          sounds: `${params}/sounds`
        },
        replayCameraMode: 'pov'
      })
    }

    return new Config({
      paths: {
        base: (params?.paths?.base) || '',
        replays: (params?.paths?.replays) || '/replays',
        maps: (params?.paths?.maps) || '/maps',
        wads: (params?.paths?.wads) || '/wads',
        skies: (params?.paths?.skies) || '/skies',
        sounds: (params?.paths?.sounds) || '/sounds'
      },
      replayCameraMode: params?.replayCameraMode === 'entity' ? 'entity' : 'pov'
    })
  }

  private readonly paths: ConfigPaths
  private readonly replayCameraMode: KrpzCameraMode

  constructor(params: ConfigOptions) {
    this.paths = { ...params.paths }
    this.replayCameraMode = params.replayCameraMode ?? 'pov'
  }

  getBasePath() {
    return this.paths.base
  }
  getReplaysPath() {
    return this.paths.replays
  }
  getMapsPath() {
    return this.paths.maps
  }
  getWadsPath() {
    return this.paths.wads
  }
  getSkiesPath() {
    return this.paths.skies
  }
  getSoundsPath() {
    return this.paths.sounds
  }

  getReplayCameraMode() {
    return this.replayCameraMode
  }
}
