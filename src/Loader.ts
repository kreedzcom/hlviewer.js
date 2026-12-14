import { createNanoEvents, type Emitter as EventEmitter } from 'nanoevents'
import type { Bsp } from './Bsp'
import { Sound } from './Sound'
import { extname } from './Util'
import type { Config } from './Config'
import { Tga } from './Parsers/Tga'
import { Wad } from './Parsers/Wad'
import { Replay } from './Replay/Replay'
import { KrpzReplay } from './Replay/Krpz/KrpzReplay'
import { KRPZ_FOOTSTEP_SOUND_NAMES } from './Replay/Krpz/KrpzFootsteps'
import { Sprite } from './Parsers/Sprite'
import { xhr, type ProgressCallback } from './Xhr'
import { BspParser } from './Parsers/BspParser'

enum LoadItemStatus {
  Loading = 1,
  Skipped = 2,
  Error = 3,
  Done = 4
}

class LoadItemBase<T> {
  name: string
  progress: number
  status: LoadItemStatus
  data: T | null

  constructor(name: string) {
    this.name = name
    this.progress = 0
    this.status = LoadItemStatus.Loading
    this.data = null
  }

  isLoading() {
    return this.status === LoadItemStatus.Loading
  }

  skip() {
    this.status = LoadItemStatus.Skipped
  }

  isSkipped() {
    return this.status === LoadItemStatus.Skipped
  }

  // TODO: Add error reason
  error() {
    this.status = LoadItemStatus.Error
  }

  isError() {
    return this.status === LoadItemStatus.Error
  }

  done(data: T) {
    this.status = LoadItemStatus.Done
    this.data = data
  }

  isDone() {
    return this.status === LoadItemStatus.Done
  }
}

class LoadItemReplay extends LoadItemBase<any> {
  type = 'replay' as const
}

class LoadItemBsp extends LoadItemBase<Bsp> {
  type = 'bsp' as const
}

class LoadItemSky extends LoadItemBase<Tga> {
  type = 'sky' as const
}

class LoadItemWad extends LoadItemBase<Wad> {
  type = 'wad' as const
}

class LoadItemSound extends LoadItemBase<Sound> {
  type = 'sound' as const
}

class LoadItemSprite extends LoadItemBase<Sprite> {
  type = 'sprite' as const
}

export type LoadItem = LoadItemReplay | LoadItemBsp | LoadItemSky | LoadItemWad | LoadItemSound | LoadItemSprite

export class Loader {
  config: Config

  replay?: LoadItemReplay
  map?: LoadItemBsp
  skies: LoadItemSky[]
  wads: LoadItemWad[]
  sounds: LoadItemSound[]
  sprites: { [name: string]: LoadItemSprite } = {}
  events: EventEmitter

  constructor(config: Config) {
    this.config = config

    this.replay = undefined
    this.map = undefined
    this.skies = []
    this.wads = []
    this.sounds = []

    this.events = createNanoEvents()
    this.events.on('error', (err: any) => {
      console.error(err)
    })
  }

  clear() {
    this.replay = undefined
    this.map = undefined
    this.skies.length = 0
    this.wads.length = 0
    this.sounds.length = 0
    this.sprites = {}
  }

  checkStatus() {
    if (this.replay && !this.replay.isDone()) {
      return
    }

    if (this.map && !this.map.isDone()) {
      return
    }

    for (const element of this.skies) {
      if (element.isLoading()) {
        return
      }
    }

    for (const element of this.wads) {
      if (element.isLoading()) {
        return
      }
    }

    for (const element of this.sounds) {
      if (element.isLoading()) {
        return
      }
    }

    const sprites = Object.entries(this.sprites)
    for (const element of sprites) {
      if (element[1].isLoading()) {
        return
      }
    }

    this.events.emit('loadall', this)
  }

  load(name: string) {
    const extension = extname(name)
    if (extension === '.dem') {
      this.loadReplay(name)
    } else if (extension === '.krpz') {
      this.loadKrpzReplay(name)
    } else if (extension === '.bsp') {
      this.loadMap(name)
    } else {
      this.events.emit('error', 'Invalid file extension', name)
    }
  }

  async loadReplay(name: string) {
    this.replay = new LoadItemReplay(name)
    this.events.emit('loadstart', this.replay)

    const progressCallback: ProgressCallback = (_1, progress) => {
      if (this.replay) {
        this.replay.progress = progress
      }

      this.events.emit('progress', this.replay)
    }

    const replayPath = this.config.getReplaysPath()
    const buffer = await xhr(`${replayPath}/${name}`, {
      method: 'GET',
      isBinary: true,
      progressCallback
    }).catch((err: any) => {
      if (this.replay) {
        this.replay.error()
      }
      this.events.emit('error', err, this.replay)
    })

    if (this.replay.isError()) {
      return
    }

    const replay = Replay.parseIntoChunks(buffer)
    this.replay.done(replay)

    this.loadMap(`${replay.maps[0].name}.bsp`)

    const sounds = replay.maps[0].resources.sounds
    for (const sound of sounds) {
      if (sound.used) {
        this.loadSound(sound.name, sound.index)
      }
    }

    this.events.emit('load', this.replay)
    this.checkStatus()
  }

  async loadKrpzReplay(name: string) {
    this.replay = new LoadItemReplay(name)
    this.events.emit('loadstart', this.replay)

    const progressCallback: ProgressCallback = (_1, progress) => {
      if (this.replay) {
        this.replay.progress = progress
      }

      this.events.emit('progress', this.replay)
    }

    const replayPath = this.config.getReplaysPath()
    const buffer = await xhr(`${replayPath}/${name}`, {
      method: 'GET',
      isBinary: true,
      progressCallback
    }).catch((err: any) => {
      if (this.replay) {
        this.replay.error()
      }
      this.events.emit('error', err, this.replay)
    })

    if (this.replay.isError()) {
      return
    }

    await this.finishKrpzLoad(buffer, name)
  }

  async loadKrpzStream(url: string) {
    this.replay = new LoadItemReplay(url)
    this.events.emit('loadstart', this.replay)

    const progressCallback: ProgressCallback = (_1, progress) => {
      if (this.replay) {
        this.replay.progress = progress
      }

      this.events.emit('progress', this.replay)
    }

    const buffer = await xhr(url, {
      method: 'GET',
      isBinary: true,
      progressCallback
    }).catch((err: any) => {
      if (this.replay) {
        this.replay.error()
      }
      this.events.emit('error', err, this.replay)
    })

    if (this.replay?.isError()) {
      return
    }

    await this.finishKrpzLoad(buffer, url)
  }

  loadKrpzFromBuffer(buffer: ArrayBufferLike) {
    this.replay = new LoadItemReplay('krpz-buffer')
    this.events.emit('loadstart', this.replay)
    return this.finishKrpzLoad(buffer, 'krpz-buffer')
  }

  private async finishKrpzLoad(buffer: ArrayBufferLike, label: string) {
    if (!this.replay) {
      return
    }

    try {
      const replay = KrpzReplay.parse(buffer, this.config.getReplayCameraMode())
      this.replay.done(replay)

      this.loadMap(`${replay.maps[0].name}.bsp`)

      for (let i = 0; i < KRPZ_FOOTSTEP_SOUND_NAMES.length; i++) {
        this.loadSound(KRPZ_FOOTSTEP_SOUND_NAMES[i], i + 1)
      }

      this.events.emit('krpzmetadata', {
        label,
        playerName: replay.playerName,
        mapName: replay.maps[0].name,
        version: Number(replay.header.version),
        communityName: replay.header.communityName,
        runTimeMs: replay.header.runTimeMs,
        checkpoints: replay.header.runCheckpoints,
        teleports: replay.header.runTeleports
      })

      this.events.emit('load', this.replay)
      this.checkStatus()
    } catch (err) {
      this.replay.error()
      this.events.emit('error', err, this.replay)
    }
  }

  async loadMap(name: string) {
    this.map = new LoadItemBsp(name)
    this.events.emit('loadstart', this.map)

    const progressCallback: ProgressCallback = (_1, progress) => {
      if (this.map) {
        this.map.progress = progress
      }

      this.events.emit('progress', this.map)
    }

    const mapsPath = this.config.getMapsPath()
    const buffer = await xhr(`${mapsPath}/${name}`, {
      method: 'GET',
      isBinary: true,
      progressCallback
    }).catch((err) => {
      if (this.map) {
        this.map.error()
      }

      this.events.emit('error', err, this.map)
    })

    if (this.map.isError()) {
      return
    }

    try {
      const map = BspParser.parse(name, buffer)
      this.map.done(map)

      map.entities
        .map((e: any) => {
          if (typeof e.model === 'string' && e.model.includes('.spr')) {
            return e.model as string
          }
          return undefined
        })
        .filter((a: string | undefined, pos: number, arr: (string | undefined)[]) => a && arr.indexOf(a) === pos)
        .map((a) => a && this.loadSprite(a))

      const worldspawn = map.entities.find((e: any) => e.classname === 'worldspawn') ?? map.entities[0]
      const skyname = worldspawn?.skyname
      if (skyname) {
        const sides = ['bk', 'dn', 'ft', 'lf', 'rt', 'up']
        sides.map((a) => `${skyname}${a}`).map((a) => this.loadSky(a))
      }

      if (map.textures.some((a) => a.isExternal) && worldspawn?.wad) {
        const wads = Array.isArray(worldspawn.wad) ? worldspawn.wad : [worldspawn.wad]
        const wadPromises = wads.map((w: string) => this.loadWad(w))
        await Promise.all(wadPromises)
      }

      this.events.emit('load', this.map)
      this.checkStatus()
    } catch (err) {
      if (this.map) {
        this.map.error()
      }
      this.events.emit('error', err, this.map)
      this.checkStatus()
    }
  }

  async loadSprite(name: string) {
    const item = new LoadItemSprite(name)
    this.sprites[name] = item
    this.events.emit('loadstart', item)

    const progressCallback: ProgressCallback = (_1, progress) => {
      item.progress = progress
      this.events.emit('progress', item)
    }

    const buffer = await xhr(`${this.config.getBasePath()}/${name}`, {
      method: 'GET',
      isBinary: true,
      progressCallback
    }).catch((err: any) => {
      item.error()
      this.events.emit('error', err, item)
      this.checkStatus()
    })

    if (item.isError()) {
      return
    }

    const sprite = Sprite.parse(buffer)
    item.done(sprite)
    this.events.emit('load', item)
    this.checkStatus()
  }

  async loadSky(name: string) {
    const item = new LoadItemSky(name)
    this.skies.push(item)
    this.events.emit('loadstart', item)

    const progressCallback: ProgressCallback = (_1, progress) => {
      item.progress = progress
      this.events.emit('progress', item)
    }

    const skiesPath = this.config.getSkiesPath()
    const buffer = await xhr(`${skiesPath}/${name}.tga`, {
      method: 'GET',
      isBinary: true,
      progressCallback
    }).catch((err: any) => {
      item.error()
      this.events.emit('error', err, item)
      this.checkStatus()
    })

    if (item.isError()) {
      return
    }

    try {
      const skyImage = Tga.parse(buffer, name)
      item.done(skyImage)
      this.events.emit('load', item)
    } catch (err) {
      item.error()
      this.events.emit('error', err, item)
    }

    this.checkStatus()
  }

  async loadWad(name: string) {
    const wadItem = new LoadItemWad(name)
    this.wads.push(wadItem)
    this.events.emit('loadstart', wadItem)

    const progressCallback: ProgressCallback = (_1, progress) => {
      wadItem.progress = progress
      this.events.emit('progress', wadItem)
    }

    const wadsPath = this.config.getWadsPath()
    const buffer = await xhr(`${wadsPath}/${name}`, {
      method: 'GET',
      isBinary: true,
      progressCallback
    }).catch((err: any) => {
      wadItem.error()
      this.events.emit('error', err, wadItem)
      this.checkStatus()
    })

    if (wadItem.isError()) {
      return
    }

    const wad = Wad.parse(buffer)
    wadItem.done(wad)

    if (!this.map?.data) {
      this.checkStatus()
      return
    }

    const map = this.map.data
    const cmp = (a: any, b: any) => a.toLowerCase() === b.toLowerCase()
    for (const entry of wad.entries) {
      if (entry.type !== 'texture') {
        continue
      }

      for (const texture of map.textures) {
        if (cmp(entry.name, texture.name)) {
          texture.width = entry.width
          texture.height = entry.height
          texture.data = entry.data
        }
      }
    }

    this.events.emit('load', wadItem)
    this.checkStatus()
  }

  async loadSound(name: string, index: number) {
    const sound = new LoadItemSound(name)
    this.sounds.push(sound)
    this.events.emit('loadstart', sound)

    const progressCallback: ProgressCallback = (_1, progress) => {
      sound.progress = progress
      this.events.emit('progress', sound)
    }

    const soundsPath = this.config.getSoundsPath()
    const buffer = await xhr(`${soundsPath}/${name}`, {
      method: 'GET',
      isBinary: true,
      progressCallback
    }).catch((err: any) => {
      sound.error()
      this.events.emit('error', err, sound)
      this.checkStatus()
    })

    if (sound.isError()) {
      return
    }

    const data = await Sound.create(buffer).catch((err: any) => {
      sound.error()
      this.events.emit('error', err, sound)
      this.checkStatus()
    })

    if (!data || sound.isError()) {
      if (!sound.isError()) {
        sound.error()
      }
      this.checkStatus()
      return
    }

    data.index = index
    data.name = name
    sound.done(data)
    this.events.emit('load', sound)
    this.checkStatus()
  }
}
