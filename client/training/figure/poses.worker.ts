// Works out an exercise's figure off the page's own thread, so the page stays quick: first what is the same in all its
// poses, with the first one (stage.ts shows it at once), then its other poses one by one.
import { figureOf, keysOf, secondsOf } from './figure.ts'
import { build } from './mesh.ts'
import { moves } from './moves.ts'
import { muscles } from './muscles.ts'
import type { MuscleName } from './muscle-names.ts'
import type { Figure, Move } from './types.ts'

/** `share` of `of` workers does its part of the poses; the first one the figure too. */
export type Order = { id: string; share: number; of: number }
export type Answer =
  | {
      id: string
      kind: 'figure'
      figure: Figure
      places: Float32Array
      keys: number
      move: { kind: Move['kind']; seconds: number; rest?: number; yaw: number; pitch: number }
      muscles: MuscleName[]
    }
  | { id: string; kind: 'pose'; index: number; places: Float32Array }
  /** This version has no figure for it. */
  | { id: string; kind: 'none' }

const send = (answer: Answer, transfer: Transferable[]) => (postMessage as (message: Answer, transfer: Transferable[]) => void)(answer, transfer)
let wanted: Order | undefined

addEventListener('message', async ({ data: order }: MessageEvent<Order>) => {
  wanted = order
  const move = moves[order.id]
  if (!move) return send({ id: order.id, kind: 'none' }, [])
  const keys = keysOf(move)
  if (order.share === 0) {
    const { places, ...figure } = figureOf(move)
    const { kind, rest, yaw, pitch = 12 } = move
    send(
      { id: order.id, kind: 'figure', figure, places, keys, move: { kind, rest, yaw, pitch, seconds: secondsOf(move) }, muscles: muscles.map((m) => m.name) },
      [places.buffer, figure.info.buffer, figure.corners.buffer, figure.lamp.buffer],
    )
  }
  for (let index = 1; index <= keys; index++) {
    if (index % order.of !== order.share) continue
    await new Promise((next) => setTimeout(next)) // so another order gets through
    if (wanted !== order) return
    const { places } = build(move.pose(index / keys))
    send({ id: order.id, kind: 'pose', index, places }, [places.buffer])
  }
})
