import { afterEach, expect, it, vi } from 'vitest'
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib'

// Exercise the public facade and real loader without WebGL, audio or network.
vi.mock('./Game', () => ({ Game: { init: vi.fn() } }))
vi.mock('./PlayerInterface', () => ({ PlayerInterface: class { draw() {} } }))
vi.mock('./Xhr', () => ({ xhr: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('publishes only replay metadata across all load paths and supports unsubscribe', async () => {
  vi.stubGlobal('AudioContext', class {})
  vi.stubGlobal('VERSION', 'test')
  vi.stubGlobal('document', { querySelector: () => ({}) })
  const { HLViewer } = await import('./index')
  const { Game } = await import('./Game')
  const { Loader } = await import('./Loader')
  const { Config } = await import('./Config')
  const { xhr } = await import('./Xhr')
  const loader = new Loader(Config.init('/assets'))
  vi.spyOn(loader, 'loadMap').mockResolvedValue(undefined)
  vi.spyOn(loader, 'loadSound').mockResolvedValue(undefined)
  const game = {
    loader, draw() {},
    load: loader.load.bind(loader),
    loadKrpzStream: loader.loadKrpzStream.bind(loader),
    loadKrpzFromBuffer: loader.loadKrpzFromBuffer.bind(loader)
  }
  vi.mocked(Game.init).mockReturnValue({ status: 'success', game } as ReturnType<typeof Game.init>)
  const viewer = HLViewer.init('#viewer', '/assets')!
  const callback = vi.fn()
  const unsubscribe = viewer.onKrpzMetadata(callback)

  // Native Nub fixture from the cs16kz contract tests.
  const body = zstdDecompressSync(Buffer.from(
    'KLUv/WCjAO0CAIQDRUxJRiFQUksCAFNURUFNXzA6MDo4AGt6X2NvbnRyYWN0AAEEAAAAIAAAAH0AAACoYQIAAAH/AAEPAAhSaJgEIN8MCRoTADIFLcCGaYZJIGHn3oIzQV4Q+A9AAg==',
    'base64'
  ))
  body.write('runner', 16)
  body.write(' Club ', 189)
  const payload = () => Uint8Array.from(zstdCompressSync(body)).buffer
  vi.mocked(xhr).mockResolvedValue(payload())
  const expected = {
    version: 2, playerName: 'runner', mapName: 'kz_contract', communityName: 'Club',
    runTimeMs: 25000, checkpoints: 1, teleports: 1
  }
  viewer.load('run.krpz')
  await vi.waitFor(() => expect(callback).toHaveBeenCalledTimes(1))
  viewer.loadKrpzStream('/stream/private-token')
  await vi.waitFor(() => expect(callback).toHaveBeenCalledTimes(2))
  viewer.loadKrpzFromBuffer(payload())
  expect(callback.mock.calls).toEqual([[expected], [expected], [expected]])

  body.fill(65, 189, 213)
  body.writeUInt32LE(0, 213)
  viewer.loadKrpzFromBuffer(payload())
  const unavailable = { ...expected, communityName: null, runTimeMs: null }
  expect(callback).toHaveBeenLastCalledWith(unavailable)
  for (const invalid of [[0xff, 0], [65, 10, 0], [32, 0]]) {
    body.set(invalid, 189)
    viewer.loadKrpzFromBuffer(payload())
    expect(callback).toHaveBeenLastCalledWith(unavailable)
  }

  const legacy = Uint8Array.from(Buffer.from(
    'KLUv/WCXAPUCAIQDRUxJRiFQUksBAFNURUFNXzA6MDo4AGt6X2NvbnRyYWN0AAEEAAAAIAAAAHEAAAACAgAAAf8AAAEQAAUmgAKAAE9yIPMMMRqTADI1kAC0D8MSw9qCM0FeEPgPQAI=',
    'base64'
  )).buffer
  viewer.loadKrpzFromBuffer(legacy)
  expect(callback).toHaveBeenLastCalledWith({ ...unavailable, version: 1, playerName: '' })
  expect(callback).toHaveBeenCalledTimes(8)

  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  viewer.loadKrpzFromBuffer(new ArrayBuffer(0))
  expect(error).toHaveBeenCalledOnce()
  unsubscribe()
  viewer.loadKrpzFromBuffer(legacy)
  expect(callback).toHaveBeenCalledTimes(8)
  expect(loader.replay?.isDone()).toBe(true)
})
