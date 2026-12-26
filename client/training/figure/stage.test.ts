// When the stage draws, over a stand-in for the graphics chip and for the workers.
import { firstToLast } from './player.ts'
import { Renderer } from './render.ts'
import { stages } from './stage.ts'

vi.mock('./render.ts', () => ({ Renderer: vi.fn() }))

afterEach(() => vi.unstubAllGlobals())

test('a figure that stands isn’t drawn again for the poses that come in, but for one it stands in', () => {
  const draw = vi.fn()
  vi.mocked(Renderer).mockImplementation(function () {
    return { show() {}, pose() {}, draw, free() {} } as unknown as Renderer
  })
  const workers: { onmessage?: (event: { data: unknown }) => void }[] = []
  let frame = (_now: number) => {}
  vi.stubGlobal('Worker', function (this: (typeof workers)[number]) {
    workers.push(Object.assign(this, { postMessage() {}, terminate() {} }))
  })
  vi.stubGlobal('requestAnimationFrame', (next: typeof frame) => ((frame = next), 1))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  for (const name of ['IntersectionObserver', 'ResizeObserver'])
    vi.stubGlobal(name, function (this: object) {
      Object.assign(this, { observe() {}, disconnect() {} })
    })
  const canvas = document.createElement('canvas')
  Object.defineProperties(canvas, { clientWidth: { value: 300 }, clientHeight: { value: 240 } })
  const stage = stages.start(canvas, { id: 'dip', dark: false, playing: false, onShown() {}, onReady() {}, onFailed() {} })
  const say = (data: object) => workers[0].onmessage!({ data })

  say({ kind: 'figure', figure: {}, keys: 8, move: { kind: 'rep', seconds: 3, yaw: 0, pitch: 0 }, muscles: [], places: new Float32Array() })
  frame(0)
  expect(draw).toHaveBeenCalledTimes(1)

  for (const index of firstToLast(8).order) {
    say({ kind: 'pose', index, places: new Float32Array() })
    frame(16)
  }
  expect(draw).toHaveBeenCalledTimes(1)

  say({ kind: 'pose', index: 0, places: new Float32Array() })
  frame(32)
  expect(draw).toHaveBeenCalledTimes(2)
  stage.stop()
})
