// Puts an exercise's figure on a canvas and plays it: asks the worker for its poses, draws while it is in sight, turns
// it, and says which muscle is where. What the page shows round it is Figure.tsx's.
import { figureColors } from './colors.ts'
import type { MuscleName } from './muscle-names.ts'
import { firstToLast, positionAt } from './player.ts'
import type { Answer, Order } from './poses.worker.ts'
import { Renderer } from './render.ts'
import type { Move } from './types.ts'

export type StageOptions = {
  id: string
  dark: boolean
  playing: boolean
  /** The figure stands there; later: enough of its poses do for it to move. */
  onShown: () => void
  onReady: () => void
  /** The figure can't be shown after all (no worker, or the graphics chip gave up). */
  onFailed: () => void
}
export type Stage = {
  play: (playing: boolean) => void
  dark: (dark: boolean) => void
  /** Turns it by so many pixels of a finger's way. */
  turn: (pixels: number) => void
  /** Lights only the muscle at this place of the canvas and answers its name; none there: the trained ones again. */
  pick: (x: number, y: number) => MuscleName | undefined
  stop: () => void
}

/** Two workers share the poses: on most phones that halves the wait. */
const workers = 2

function start(canvas: HTMLCanvasElement, options: StageOptions): Stage {
  const renderer = new Renderer(canvas)
  const crew = Array.from({ length: workers }, () => new Worker(new URL('./poses.worker.ts', import.meta.url), { type: 'module' }))
  let { dark, playing } = options
  let figure:
    | { keys: number; round?: number[]; move: { kind: Move['kind']; seconds: number; rest?: number; yaw: number; pitch: number }; muscles: MuscleName[] }
    | undefined
  let missing = Infinity
  const early: { index: number; places: Float32Array }[] = [] // poses that came before the figure they belong to
  let [yaw, t, clock, picked] = [0, 0, 0, undefined as number | undefined]
  let [seen, dirty, stopped, last, frame] = [true, true, false, 0, 0]
  // Fewer pixels while a slow chip plays, so it stays smooth.
  let [slow, share] = [16, 1]

  const size = () => [canvas.clientWidth, canvas.clientHeight] as const
  const colors = () => figureColors[dark ? 'dark' : 'light']
  /** Which stored pose (a fraction: between two) shows it now. */
  const shown = () => {
    const { keys, round } = figure!
    if (!round) return t * keys
    const x = t * (round.length - 1)
    const i = Math.min(round.length - 2, Math.floor(x))
    return (round[i] + (round[i + 1] - round[i]) * (x - i)) * keys
  }
  const look = () => ({ yaw, pitch: figure!.move.pitch })
  const put = ({ index, places }: { index: number; places: Float32Array }) => {
    renderer.pose(index, places)
    // (Only for a pose it stands in: drawing is dear on a slow chip, and all of them come in while it waits to move.)
    if (Math.abs(index - shown()) < 1) dirty = true
    if (--missing === 0) options.onReady()
  }

  function fail() {
    if (stopped) return
    stop()
    options.onFailed()
  }
  for (const [share, worker] of crew.entries()) {
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.kind === 'none') return fail()
      if (data.kind === 'pose') {
        if (figure) put(data)
        else early.push(data)
        return
      }
      figure = data
      missing = firstToLast(data.keys).enough
      yaw = data.move.yaw
      renderer.show(data.figure, data.keys)
      renderer.pose(0, data.places)
      dirty = true
      early.forEach(put)
      options.onShown()
    }
    worker.onerror = fail
    worker.postMessage({ id: options.id, share, of: workers } satisfies Order)
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const passed = now - last
    last = now
    const [w, h] = size()
    if (!figure || !seen || !w) return
    if (playing && missing <= 0 && passed < 500) {
      clock += Math.min(100, passed) / 1000
      const next = positionAt(figure.move.kind, figure.move.seconds, clock, figure.move.rest)
      if (next !== t) [t, dirty] = [next, true]
      slow = slow * 0.92 + passed * 0.08
      if (slow > 27 && share > 0.55) [share, slow] = [share - 0.1, 18]
    }
    if (!dirty) return
    dirty = false
    const density = Math.min(2.5, Math.max(2, window.devicePixelRatio || 1)) * (playing ? share : 1)
    renderer.draw(shown(), look(), w, h, density, colors(), picked)
  }
  frame = requestAnimationFrame(tick)

  const watch = new IntersectionObserver(([entry]) => ([seen, dirty] = [entry.isIntersecting, true]))
  watch.observe(canvas)
  const resized = new ResizeObserver(() => (dirty = true))
  resized.observe(canvas)
  canvas.addEventListener('webglcontextlost', fail)

  function stop() {
    if (stopped) return
    stopped = true
    cancelAnimationFrame(frame)
    watch.disconnect()
    resized.disconnect()
    canvas.removeEventListener('webglcontextlost', fail)
    for (const worker of crew) worker.terminate()
    renderer.free()
  }
  return {
    play(on) {
      ;[playing, dirty] = [on, true]
    },
    dark(on) {
      ;[dark, dirty] = [on, true]
    },
    turn(pixels) {
      ;[yaw, dirty] = [yaw - pixels * 0.5, true]
    },
    pick(x, y) {
      if (!figure) return
      const [w, h] = size()
      picked = renderer.at(x, y, shown(), look(), w, h, colors())
      dirty = true
      return picked === undefined ? undefined : figure.muscles[picked]
    },
    stop,
  }
}

/** Whether this browser can show the figure, and how to start it (the tests put their own here). */
export const stages = {
  supported: () => typeof WebGL2RenderingContext !== 'undefined' && typeof Worker !== 'undefined' && typeof IntersectionObserver !== 'undefined',
  start,
}
