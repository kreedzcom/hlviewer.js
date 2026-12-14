import { Game } from './Game'
import { Config } from './Config'
import { PlayerInterface } from './PlayerInterface'

export interface KrpzMetadata {
  version: 1 | 2
  playerName: string
  mapName: string
  communityName: string | null
  runTimeMs: number | null
  checkpoints: number
  teleports: number
}

declare const VERSION: string

class HLV {
  public static readonly VERSION = VERSION

  private readonly game: Game

  constructor(game: Game) {
    this.game = game
  }

  load(name: string) {
    this.game.load(name)
  }

  loadKrpzStream(url: string) {
    this.game.loadKrpzStream(url)
  }

  loadKrpzFromBuffer(buffer: ArrayBufferLike) {
    this.game.loadKrpzFromBuffer(buffer)
  }

  /** Subscribe before loading. The returned function removes this listener. */
  onKrpzMetadata(callback: (metadata: KrpzMetadata) => void): () => void {
    return this.game.loader.events.on('krpzmetadata', (metadata: KrpzMetadata) => {
      // The internal event also has a label that may contain a private stream URL.
      const { version, playerName, mapName, communityName, runTimeMs, checkpoints, teleports } = metadata
      try {
        callback({ version, playerName, mapName, communityName, runTimeMs, checkpoints, teleports })
      } catch (error) {
        // A consumer exception must not turn a successful parse into a load failure.
        console.error('KRPZ metadata callback failed', error)
      }
    })
  }

  setTitle(title: string) {
    this.game.setTitle(title)
  }

  getTitle() {
    return this.game.getTitle()
  }
}

export namespace HLViewer {
  export function init(rootSelector: string, params: Config | string) {
    const node = document.querySelector(rootSelector)
    if (!node) {
      return null
    }

    const config = Config.init(params)
    const result = Game.init(config)
    if (result.status === 'success') {
      const game = result.game
      const ui = new PlayerInterface(game, node)

      ui.draw()
      game.draw()

      return new HLV(game)
    }

    return null
  }
}

if (globalThis.window !== undefined) {
  Object.assign(globalThis, { HLViewer })
}
