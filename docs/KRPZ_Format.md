# KRPZ replay format (hlviewer.js)

hlviewer.js can play **KRPZ** replays (`.krpz`) produced by the [cs16kz](https://github.com/nquinquenel/cs16kz) KZ Global API plugin.

The canonical binary specification lives in the cs16kz repository:

- [cs16kz/docs/replay-format.md](https://github.com/nquinquenel/cs16kz/blob/main/docs/replay-format.md)
- [cs16kz/src/kz_global_api/include/krp_format.h](https://github.com/nquinquenel/cs16kz/blob/main/src/include/krp_format.h)

## Supported files

| Extension | Description |
|-----------|-------------|
| `.krpz` | Column-major body, zstd-compressed (production replays) |

The viewer accepts KRP v1 (112-byte frames) and v2 (124-byte frames).
Both use a 256-byte header and 16-byte masks. The v2 header adds a community
name and reported finish time in milliseconds. Each v2 frame appends game
time in seconds and a monotonic microsecond counter. Playback still uses
`frametime` so pauses and command bursts do not change the playback clock.

## Playback behavior

- Map name is read from the 256-byte KRPZ header and the matching `.bsp` is loaded from the configured maps path.
- Camera defaults to **first-person POV** (`origin` + eye offset, `cmd.viewangles`).
- Set `replayCameraMode: 'entity'` in the hlviewer config for a third-person follow camera (`origin` + `vars.v_angle`).
- Footstep sounds are **synthesized** from movement data (flags, buttons, speed). KRPZ files do not embed audio.
- Preload footstep WAVs (`player/pl_step*.wav`) on your sounds path when serving KRPZ replays.

## Usage

```javascript
HLViewer.init('#viewer', {
  paths: {
    base: '/assets',
    replays: '/assets/replays',
    maps: '/assets/maps',
    sounds: '/assets/sounds'
  },
  replayCameraMode: 'pov' // or 'entity'
})

viewer.load('0_01234567_STEAM_1_2_3.krpz')
```

## Implementation

Parser code is under `src/Replay/Krpz/`:

- `KrpzCodec.ts` — header validation, zstd decompress, column/row decode
- `KrpzReplay.ts` — converts ticks into demo-compatible replay chunks for the existing player
- `KrpzFootsteps.ts` — footstep heuristics ported from plugin SR bot playback
