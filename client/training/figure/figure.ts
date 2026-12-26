// An exercise's figure as the worker makes it (poses.worker.ts) and the developer's tool shows it (scripts/figure.ts):
// its poses, which muscles show as worked, and what to fit the picture round.
import { type MuscleGroup, muscles } from './muscles.ts'
import { build } from './mesh.ts'
import { along, paceOf } from './pace.ts'
import { solve } from './skeleton.ts'
import { type Figure, type Gear, type Move, type Side, type Skeleton, sides } from './types.ts'
import { type V, add, clamp, mul } from './vec.ts'

/** Poses worked out along a movement; the drawing blends between them. */
export const keysOf = (move: Move) => move.keys ?? { rep: 24, lift: 24, hold: 4, loop: 24, path: 40 }[move.kind]
/** The t of each stored pose, and for a loop which of them shows t = 0…1 (evenly spaced; the others go by the way). */
export function spread(move: Move) {
  const keys = keysOf(move)
  const { times, way } = paceOf(move)
  return {
    times: Array.from({ length: keys + 1 }, (_, i) => along(way, times, i / keys)),
    round: move.kind === 'loop' ? Array.from({ length: 97 }, (_, i) => along(times, way, i / 96)) : undefined,
  }
}
/** Seconds of one round. */
export const secondsOf = (move: Move) => move.seconds ?? { rep: 4, lift: 4, hold: 5, loop: 2.4, path: 16 }[move.kind]

const legs: MuscleGroup[] = ['glutes', 'quads', 'hams', 'adductors', 'calves', 'shins']

/** Per point of the surface: 1 worked, 2 helping, 0 neither. */
export function lampOf(move: Move, info: Float32Array, points: number): Uint8Array {
  const levels = muscles.map((m) => {
    const is = (names: string[] = []) => names.includes(m.name) || names.includes(m.g)
    return is(move.main) ? 1 : is(move.help) ? 2 : 0
  })
  const lamp = new Uint8Array(points)
  for (let i = 0; i < points; i++) {
    const id = info[i * 8 + 2]
    if (!id || info[i * 8 + 3] > 0) continue
    const index = (id - 1) >> 1
    const side: Side = (id - 1) & 1 ? 1 : -1
    const limb = legs.includes(muscles[index].g) || ['shoulders', 'biceps', 'triceps', 'forearms', 'cuff'].includes(muscles[index].g)
    if (move.one && limb && side !== move.one && !(move.both ?? []).includes(muscles[index].g)) continue
    if (move.flank && muscles[index].g === 'obliques' && side !== move.flank) continue
    lamp[i] = levels[index]
  }
  return lamp
}

/** The body's and the equipment's farthest points over the movement; big equipment only as far as it is near the body. */
export function outlineOf(move: Move): V[] {
  const all: V[] = []
  const things: V[] = []
  const moments = move.kind === 'path' || move.kind === 'loop' ? [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875] : move.kind === 'hold' ? [0] : [0, 0.5, 1]
  for (const t of moments) {
    const k = solve(move.pose(t))
    all.push(...bodyOutline(k))
    things.push(...k.gear.flatMap(corners))
  }
  const [low, high]: [V, V] = [
    [9, 9, 9],
    [-9, -9, -9],
  ]
  for (const p of all) for (let i = 0; i < 3; i++) [low[i], high[i]] = [Math.min(low[i], p[i]), Math.max(high[i], p[i])]
  // upwards farther: what a cable or a band hangs from belongs in the picture
  const [near, above] = [0.3, 0.6]
  return [...all, ...things.map((p) => p.map((v, i) => clamp(v, low[i] - near, high[i] + (i === 1 ? above : near))) as V)]
}
function bodyOutline(k: Skeleton): V[] {
  const F = k.F
  const all: V[] = [
    add(F.D.o, mul(F.D.Y, 0.12)),
    add(F.D.o, mul(F.D.X, 0.1)),
    add(F.D.o, mul(F.D.X, -0.09)),
    k.B(0.1, 0.35, 0),
    k.B(-0.1, 0.35, 0),
    k.B(-0.12, 0, 0),
    k.B(-0.12, -0.12, 0),
    k.B(0.09, 0, 0),
  ]
  for (const s of sides) {
    for (const n of ['S', 'H', 'F', 'W', 'T', 'K', 'A'] as const) all.push(F[`${n}${s}`].o)
    all.push(add(F[`A${s}`].o, k.shoe[s].toe), add(F[`A${s}`].o, k.shoe[s].heel), add(F[`W${s}`].o, mul(F[`W${s}`].Y, 0.17)))
  }
  return all
}
function corners(g: Gear): V[] {
  switch (g.kind) {
    case 'box':
      return [-1, 1].flatMap((a) =>
        [-1, 1].flatMap((b) =>
          [-1, 1].map((c) => add(add(g.c, mul(g.axes[0], a * g.half[0])), add(mul(g.axes[1], b * g.half[1]), mul(g.axes[2], c * g.half[2])))),
        ),
      )
    case 'rod':
      return [g.a, g.b]
    case 'disc':
    case 'turned': {
      const r = g.kind === 'disc' ? g.r : Math.max(...g.profile.map(([q]) => q))
      return (
        [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ] as V[]
      ).flatMap((n, i) => (Math.abs(g.axis[i]) > 0.9 ? [] : [add(g.c, mul(n, r)), add(g.c, mul(n, -r))]))
    }
    default:
      return g.points
  }
}

/** All of an exercise's figure but its later poses. */
export function figureOf(move: Move): Figure & { places: Float32Array } {
  const mesh = build(move.pose(0), true)
  return {
    info: mesh.info!,
    corners: mesh.corners!,
    points: mesh.points,
    places: mesh.places,
    lamp: lampOf(move, mesh.info!, mesh.points),
    outline: outlineOf(move),
    frame: move.frame,
    through: !!move.through,
    air: !!move.air,
  }
}
