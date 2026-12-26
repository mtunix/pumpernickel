// The figure's surface for one pose: triangles with normals. The body has the same points in every pose of every
// exercise (only their places change), so its triangles and its points' data are made once; the equipment follows it.
import { type Muscle, muscles } from './muscles.ts'
import { type Spot, clearBall, clearTrunk, fingertip, girth, outward, place, solve, standard } from './skeleton.ts'
import { type BoneName, type Gear, type Pose, type Side, type Skeleton, sides } from './types.ts'
import { type V, add, at, clamp, cos, cross, dot, len, mix, mul, norm, reject, sin, smooth, sub, sum } from './vec.ts'

/** What a point is of, for the shader (render.ts). */
export const surface = { muscle: 0, body: 1, metal: 2, plate: 3, pad: 4, bone: 5, band: 6, cable: 7, wood: 8, wall: 9, stack: 10, color: 11 }

/** Per point: across and along (0…1), the muscle's id (0: none; 2·index + 1 left, + 2 right), surface, fibres, their slant, tendon ends. */
export const infoSize = 8
type Info = { id?: number; kind: number; fib?: number; pen?: number; ta?: number; tb?: number }
/** A ring of a tube: middle, the direction of its height, half its width and height, how far along it is. */
type Ring = { p: V; N: V; w: number; h: number; v?: number }

/** Collects triangles. The first time also the points' data and the triangles' corners; later only the places. */
class Mesher {
  places: number[] = []
  info: number[] = []
  corners: number[] = []
  points = 0
  full: boolean
  constructor(full: boolean) {
    this.full = full
  }
  point(p: V, n: V) {
    this.places.push(p[0], p[1], p[2], n[0], n[1], n[2])
  }
  grid(rows: number, columns: number) {
    if (this.full)
      for (let i = 0; i < rows - 1; i++)
        for (let j = 0; j < columns - 1; j++) {
          const a = this.points + i * columns + j
          const b = a + columns
          this.corners.push(a, b, a + 1, a + 1, b, b + 1)
        }
    this.points += rows * columns
  }

  /** Rings joined to a tube; its normals come from the finished surface, so they are right after any push. */
  loft(rings: Ring[], seg: number, info: Info, square = 1) {
    if (info.kind === surface.body || info.kind === surface.bone) rings = this.capped(rings)
    const n = rings.length
    const P: V[] = []
    const T: V[] = []
    for (let i = 0; i < n; i++) {
      const r = rings[i]
      T[i] = norm(sub(rings[Math.min(n - 1, i + 1)].p, rings[Math.max(0, i - 1)].p))
      const N = norm(reject(r.N, T[i]))
      const W = cross(T[i], N)
      for (let j = 0; j <= seg; j++) {
        const [c, s] = circle(seg, j, square)
        const [a, b] = [r.w * c, r.h * s]
        P.push([r.p[0] + W[0] * a + N[0] * b, r.p[1] + W[1] * a + N[1] * b, r.p[2] + W[2] * a + N[2] * b])
      }
    }
    const g = (i: number, j: number) => P[i * (seg + 1) + ((j + seg) % seg)]
    for (let i = 0; i < n; i++)
      for (let j = 0; j <= seg; j++) {
        const p = P[i * (seg + 1) + j]
        const end = i === 0 ? -1 : i === n - 1 ? 1 : 0
        let N = cross(sub(g(i, j + 1), g(i, j - 1)), sub(g(Math.min(n - 1, i + 1), j), g(Math.max(0, i - 1), j)))
        const o = sub(p, rings[i].p)
        if (len(N) < 1e-12 || len(o) < 1e-5) N = end ? mul(T[i], end) : o
        N = norm(N)
        if (dot(N, o) < -1e-9) N = mul(N, -1)
        this.point(p, N)
        if (this.full) this.info.push(j / seg, rings[i].v ?? i / (n - 1), info.id ?? 0, info.kind, info.fib ?? 0, info.pen ?? 0, info.ta ?? 0, info.tb ?? 0)
      }
    this.grid(n, seg + 1)
  }
  /** Round ends, so nothing is open. */
  private capped(rings: Ring[]) {
    let out = [...rings]
    for (const e of [0, 1]) {
      const [a, b] = e ? [out.at(-1)!, out.at(-2)!] : [out[0], out[1]]
      const q = Math.min(a.w, a.h)
      if (q < 0.0045) continue
      const d = norm(sub(a.p, b.p))
      const cap = (
        [
          [0.35, 0.8],
          [0.55, 0.45],
          [0.62, 0.02],
        ] as const
      ).map(([o, f]) => ({ ...a, p: add(a.p, mul(d, o * q)), w: a.w * f, h: a.h * f }))
      out = e ? [...out, ...cap] : [...cap.reverse(), ...out]
    }
    return out
  }

  /** One closed sheet through several paths: rows along it, each from edge to edge. */
  plate(rows: { p: V; N: V; h: number }[][], info: Info) {
    const n = rows.length
    const wide = rows[0].length
    const C = 2 * wide
    const P: V[] = []
    const of: { N: V; top: boolean; u: number }[] = []
    for (const row of rows)
      for (let q = 0; q <= C; q++) {
        const i = q % C
        const top = i < wide
        const x = row[top ? i : C - 1 - i]
        P.push(add(x.p, mul(x.N, top ? x.h : -x.h * 0.45)))
        of.push({ N: x.N, top, u: (top ? i : C - 1 - i) / (wide - 1) })
      }
    const g = (j: number, q: number) => P[clamp(j, 0, n - 1) * (C + 1) + ((q + C) % C)]
    for (let j = 0; j < n; j++)
      for (let q = 0; q <= C; q++) {
        const a = j * (C + 1) + q
        const { N: N0, top, u } = of[a]
        let N = norm(cross(sub(g(j, q + 1), g(j, q - 1)), sub(g(j + 1, q), g(j - 1, q))))
        if (dot(N, N0) * (top ? 1 : -1) < 0) N = mul(N, -1)
        this.point(P[a], N)
        if (this.full) this.info.push(0.03 + u * 0.44, j / (n - 1), info.id!, info.kind, info.fib! * 2, info.pen!, info.ta!, info.tb!)
      }
    this.grid(n, C + 1)
  }

  /** A shape with hard edges: rings about a fixed direction, each step of it with its own normals. */
  hard(rings: Ring[], T: V, seg: number, kind: number, square = 1) {
    const n = rings.length
    const P: V[] = []
    const W = cross(T, rings[0].N)
    for (const r of rings)
      for (let j = 0; j <= seg; j++) {
        const [c, s] = circle(seg, j, square)
        P.push(sum(r.p, mul(W, r.w * c), mul(rings[0].N, r.h * s)))
      }
    const g = (a: number, b: number) => P[a * (seg + 1) + ((b + seg) % seg)]
    for (let i = 0; i < n - 1; i++) {
      for (const ring of [i, i + 1])
        for (let j = 0; j <= seg; j++) {
          const p = P[ring * (seg + 1) + j]
          let N = cross(sub(g(i, j + 1), g(i, j - 1)), sub(g(i + 1, j), g(i, j)))
          if (len(N) < 1e-12) N = cross(sub(g(i + 1, j + 1), g(i + 1, j - 1)), sub(g(i + 1, j), g(i, j)))
          this.point(p, mul(norm(N), -1))
          if (this.full) this.info.push(j / seg, len(sub(p, rings[ring].p)), 0, kind, 0, 0, 0, 0)
        }
      this.grid(2, seg + 1)
    }
  }
  /** Pairs of radius and height turned about an axis. */
  lathe(c: V, axis: V, profile: [number, number][], kind: number, seg = 28) {
    // Its points start from one and the same direction in every pose, so the drawing can blend them: one that lies far
    // from the planes in which equipment tips (level, ahead, sideways).
    const N = norm(reject(askew, axis))
    this.hard(
      profile.map(([r, h]) => ({ p: add(c, mul(axis, h)), N, w: r, h: r })),
      axis,
      seg,
      kind,
    )
  }
}

const askew = norm([1, 1, 1])

const circles = new Map<number, [number, number][]>()
/** The j-th of `seg` points of a circle; `square` below 1 pushes it towards a square. */
function circle(seg: number, j: number, square: number) {
  const key = seg * 100 + Math.round(square * 50)
  let all = circles.get(key)
  if (!all) {
    const exact = (x: number) => (Math.abs(x) < 1e-9 ? 0 : Math.sign(x) * Math.abs(x) ** square)
    all = Array.from({ length: seg + 1 }, (_, i) => [exact(Math.cos((i / seg) * 2 * Math.PI)), exact(Math.sin((i / seg) * 2 * Math.PI))])
    circles.set(key, all)
  }
  return all[j]
}

type Knot = { p: V; N: V; w?: number; h?: number }
/** n points along a smooth curve through the knots. */
function curve(knots: Knot[], n: number): Required<Ring>[] & { length: number; long: number } {
  const T = [0]
  for (let i = 1; i < knots.length; i++) T.push(T[i - 1] + Math.max(1e-4, len(sub(knots[i].p, knots[i - 1].p))))
  const L = T.at(-1)!
  const slope = knots.map((_, i) => {
    const [a, b] = [Math.max(0, i - 1), Math.min(knots.length - 1, i + 1)]
    return mul(sub(knots[b].p, knots[a].p), 1 / (T[b] - T[a]))
  })
  const out = [] as unknown as Required<Ring>[] & { length: number; long: number }
  let i = 0
  for (let j = 0; j < n; j++) {
    const s = (L * j) / (n - 1)
    while (i < knots.length - 2 && T[i + 1] < s) i++
    const d = T[i + 1] - T[i]
    const u = (s - T[i]) / d
    const [u2, u3] = [u * u, u * u * u]
    const [a, b, ma, mb] = [knots[i], knots[i + 1], slope[i], slope[i + 1]]
    const [ka, kma, kb, kmb] = [2 * u3 - 3 * u2 + 1, (u3 - 2 * u2 + u) * d, -2 * u3 + 3 * u2, (u3 - u2) * d]
    const p: V = [0, 0, 0]
    for (let q = 0; q < 3; q++) p[q] = a.p[q] * ka + ma[q] * kma + b.p[q] * kb + mb[q] * kmb
    out.push({ p, N: norm(at(a.N, b.N, u)), w: mix(a.w ?? 1, b.w ?? 1, u), h: mix(a.h ?? 1, b.h ?? 1, u), v: j / (n - 1) })
  }
  out.long = L
  return out
}

const skin: Info = { kind: surface.body }
/** Skin that lies under muscles: darker, like flesh. */
const deep: Info = { kind: surface.body, fib: 1 }

/** Standing at ease: each muscle's length in it is the one it neither swells nor thins at. */
const atEase: Pose = {
  pel: [0, 0.935, 0],
  p: 0,
  head: 0,
  palm: (s) => [0, 0, -s],
  arm: (s) => [
    [0.05, -1, s * 0.12],
    [0.16, -1, s * 0.06],
  ],
  foot: (s) => ({ ankle: [0, 0.073, s * 0.1], ball: [0.125, -0.06, s * 0.01], toe: [0.185, -0.066, s * 0.015], heel: [-0.052, -0.061, 0] }),
  gear: () => [],
}
let easeLengths: Map<string, number> | undefined
function restLength(muscle: number, s: Side) {
  if (!easeLengths) {
    easeLengths = new Map()
    const k = solve(atEase)
    for (const [i, q] of muscles.entries())
      for (const side of sides) easeLengths.set(`${i}/${side}`, curve(along(k, side, q.paths ? q.paths[q.paths.length >> 1] : q.path!), 18).long)
  }
  return easeLengths.get(`${muscle}/${s}`)!
}
const along = (k: Skeleton, s: Side, path: Spot[]) => path.map((spot) => ({ p: place(k, s, spot), N: outward(k, s, spot) }))

export type Mesh = { places: Float32Array; info?: Float32Array; corners?: Uint32Array; points: number; body: number; skeleton: Skeleton }

/** The surface of a pose; `full`: also the points' data and the triangles. */
export function build(pose: Pose, full = false): Mesh {
  const k = solve(pose)
  const M = new Mesher(full)
  trunk(k, M)
  head(k, M)
  for (const s of sides) {
    limbs(k, M, s)
    foot(k, M, s)
    hand(k, M, s)
  }
  for (const [i, q] of muscles.entries()) for (const s of sides) muscle(k, M, s, q, i)
  const body = M.points
  for (const g of k.gear) gear(M, g)
  const mesh: Mesh = { places: new Float32Array(M.places), points: M.points, body, skeleton: k }
  if (full) Object.assign(mesh, { info: new Float32Array(M.info), corners: new Uint32Array(M.corners) })
  return mesh
}

function trunk(k: Skeleton, M: Mesher) {
  const rings: Ring[] = []
  for (let y = -0.09; y < 0.575; y += 0.03) {
    const [a, b, middle] = girth(y)
    rings.push({ p: k.B(middle, y, 0), N: k.spine(y).f, w: b, h: a })
  }
  rings.push({ p: k.neck, N: k.F.D.X, w: 0.045, h: 0.05 }, { p: place(k, 1, ['D', -0.018, -0.06, 0]), N: k.F.D.X, w: 0.046, h: 0.052 })
  rings.unshift({ ...rings[0], p: add(rings[0].p, mul(k.spine(-0.09).u, -0.012)), w: 0.005, h: 0.008 })
  M.loft(rings, 28, deep, 0.92)
  // the breastbone
  const bone = [
    [0.092, 0.338, 0.007, 0.004],
    [0.1, 0.355, 0.012, 0.005],
    [0.101, 0.4, 0.0135, 0.005],
    [0.096, 0.45, 0.0135, 0.005],
    [0.084, 0.487, 0.017, 0.006],
    [0.07, 0.508, 0.014, 0.006],
  ]
  M.loft(
    curve(
      bone.map(([x, y, w, h]) => ({ p: k.B(x - 0.004, y, 0), N: k.spine(y).f, w, h })),
      16,
    ),
    12,
    { kind: surface.bone },
  )
}

/** What lies under the muscles of a side: shoulder, arm and leg; the collarbone and the shoulder blade's ridge. */
/** What fills the hip, in its frame G; the buttock muscles go round it. */
const hipBall: [number, number, number] = [-0.036, 0.004, -0.008]

function limbs(k: Skeleton, M: Mesher, s: Side) {
  type Knob = [...Spot, number, number?]
  const front = (f: Spot[0]) => k.F[(f === 'B' ? `S${s}` : `${f}${s}`) as BoneName].X
  const tube = (knobs: Knob[], seg: number, n = 0, info = skin) => {
    const rings = knobs.map(([f, x, y, z, w, h]) => ({ p: place(k, s, [f, x, y, z]), N: norm(front(f)), w, h: h ?? w }))
    M.loft(n ? curve(rings, n) : rings, seg, info)
  }
  const ball = (f: Spot[0], x: number, y: number, z: number, r: number, info = skin) =>
    tube(
      [-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map((q): Knob => [f, x, y + q * r * (f === 'S' ? -1 : 1), z, Math.max(0.002, r * Math.sqrt(1 - q * q))]),
      12,
      0,
      info,
    )
  tube(
    [
      ['T', 0, -0.05, 0, 0.02],
      ['T', 0, -0.02, 0, 0.055],
      ['T', 0, 0.06, 0, 0.06],
      ['T', 0, 0.16, 0, 0.052],
      ['T', 0, 0.3, 0, 0.044],
      ['T', 0, 0.4, 0, 0.042],
      ['T', 0, 0.445, 0, 0.03],
    ],
    16,
    14,
    deep,
  )
  ball('N', -0.002, 0, 0, 0.0455)
  ball('G', ...hipBall, 0.066, deep)
  tube(
    [
      ['K', 0, -0.02, 0, 0.03],
      ['K', 0, 0.03, 0, 0.041, 0.039],
      ['K', 0, 0.1, 0, 0.036, 0.034],
      ['K', 0, 0.25, 0, 0.029, 0.029],
      ['K', 0, 0.37, 0, 0.026, 0.028],
      ['K', 0, 0.42, 0, 0.03, 0.032],
      ['A', 0, 0.014, 0, 0.028],
    ],
    16,
    16,
  )
  tube(
    [
      ['N', 0.034, -0.03, 0, 0.004],
      ['N', 0.042, -0.022, 0, 0.018, 0.011],
      ['N', 0.046, 0, 0, 0.021, 0.014],
      ['N', 0.042, 0.02, 0, 0.015, 0.01],
      ['N', 0.036, 0.028, 0, 0.004],
    ],
    12,
    9,
  )
  tube(
    [
      ['B', -0.018, 0.585, 0.012, 0.022, 0.024],
      ['B', -0.02, 0.548, 0.035, 0.028, 0.028],
      ['B', -0.018, 0.518, 0.075, 0.031, 0.03],
      ['S', -0.012, 0.022, -0.035, 0.026],
      ['S', -0.004, 0.026, -0.004, 0.02],
    ],
    12,
    12,
    deep,
  )
  tube(
    [
      ['B', 0, 0.4, 0.085, 0.05, 0.045],
      ['P', -0.004, -0.05, -0.035, 0.04],
      ['H', 0, 0.05, -0.004, 0.03],
    ],
    12,
    8,
    deep,
  )
  ball('S', 0, 0.002, 0, 0.044, deep)
  tube(
    [
      ['H', 0, -0.01, 0, 0.03],
      ['H', 0, 0.06, 0, 0.034],
      ['H', 0, 0.15, 0, 0.027],
      ['H', 0, 0.25, 0, 0.027],
      ['H', 0, 0.31, 0, 0.022],
    ],
    14,
    10,
    deep,
  )
  ball('E', -0.001, 0, 0, 0.0275)
  tube(
    [
      ['F', 0, -0.015, 0, 0.022],
      ['F', 0, 0.03, 0, 0.032, 0.03],
      ['F', 0, 0.12, 0, 0.027, 0.025],
      ['F', 0, 0.2, 0, 0.0225, 0.018],
      ['W', 0, -0.002, 0, 0.0255, 0.0165],
    ],
    16,
    14,
  )
  const collar: [...Spot, number][] = [
    ['B', 0.064, 0.5, 0.016, 0.011],
    ['B', 0.07, 0.511, 0.065, 0.0072],
    ['S', 0.03, 0.044, -0.045, 0.0066],
    ['S', 0.012, 0.052, -0.006, 0.01],
  ]
  M.loft(
    curve(
      collar.map(([f, x, y, z, w]) => ({ p: place(k, s, [f, x, y, z]), N: k.spine(0.5).u, w, h: w })),
      12,
    ),
    8,
    { kind: surface.bone },
  )
  const ridge: [...Spot, number, number][] = [
    ['S', -0.07, 0.026, -0.078, 0.005, 0.004],
    ['S', -0.044, 0.046, -0.034, 0.0075, 0.0055],
    ['S', -0.016, 0.0545, -0.006, 0.0125, 0.0065],
    ['S', 0.012, 0.0525, -0.007, 0.0105, 0.006],
  ]
  M.loft(
    curve(
      ridge.map(([f, x, y, z, w, h]) => ({ p: place(k, s, [f, x, y, z]), N: k.F[`S${s}`].Y, w, h })),
      14,
    ),
    10,
    { kind: surface.bone },
  )
}

function muscle(k: Skeleton, M: Mesher, s: Side, q: Muscle, index: number) {
  const id = index * 2 + (s > 0 ? 2 : 1)
  const shoulder = k.F[`S${s}`]
  const joint = add(shoulder.o, mul(shoulder.Y, -0.004))
  const hip = place(k, s, ['G', ...hipBall])
  if (q.paths) {
    const [rows, wide] = [16, 11]
    const lines = q.paths.map((path) => curve(along(k, s, path), rows))
    const middle = lines[lines.length >> 1].long
    const swell = clamp((restLength(index, s) / middle) ** 0.5, 0.8, 1.3)
    const G = Array.from({ length: rows }, (_, j) => {
      const v = j / (rows - 1)
      const belly = q.ta === 1 ? 1 : Math.sin(Math.PI * clamp((v - q.ta * 0.4) / (1 - q.ta * 0.4 - q.tb * 0.5))) ** 0.6
      const cap = Math.min(1, Math.sqrt(clamp(Math.min(v, 1 - v) * 12 + 0.02)))
      return curve(
        lines.map((c) => c[j]),
        wide,
      ).map((x, i) => {
        const u = i / (wide - 1)
        const h = q.h * mix(q.ta === 1 ? 0.34 : 0.2, 1, belly) * cap * swell * mix(0.3, 1, Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)))
        let p = x.p
        if (q.t) p = clearTrunk(k, p, h * 0.42)
        if (q.b) p = clearBall(p, joint, 0.047 + h * 0.45)
        if (q.g === 'glutes') p = clearBall(clearTrunk(k, p, h * 0.42), hip, 0.066 + h * 0.42)
        return { p, N: x.N, h }
      })
    })
    // fibres and slant from the muscle at ease, so they don't change with the pose
    const at0 = restLength(index, s)
    M.plate(G, { id, kind: surface.muscle, fib: fibresOf(index, s, G), pen: q.pen * at0 * 60, ta: q.ta, tb: q.tb })
    return
  }
  const bar = (k.o.grip ?? 'bar') === 'bar'
  // on the hand a tendon lies on the skin, and goes into it before the knuckle
  const path = q.path!.map((c): Spot =>
    q.hand && c[0] === 'W' && c[2] > 0.01 ? ['W', backOfHand(bar, c[2], c[3]) + (c[2] > 0.06 ? 0.0035 : 0), c[2], c[3]] : c,
  )
  const rings = curve(along(k, s, path), q.n ?? (q.hand || q.g === 'sinew' ? 14 : 18))
  const swell = clamp((restLength(index, s) / rings.long) ** 0.55, 0.82, 1.3)
  const [a, b] = [q.ta * 0.45, q.tb * 0.45]
  for (const r of rings) {
    const belly = q.ta === 1 ? 1 : Math.sin(Math.PI * clamp((r.v - a) / (1 - a - b))) ** 0.7
    const cap = Math.min(1, Math.sqrt(clamp(Math.min(r.v, 1 - r.v) * 14 + 0.03)))
    r.w = q.w * mix(q.tw, 1, belly) * cap * swell ** 0.35
    r.h = q.h * mix(Math.min(q.tw, 0.42), 1, belly) * cap * (q.ta === 1 ? 1 : swell)
    if (q.t) r.p = clearTrunk(k, r.p, r.h * 0.45)
    if (q.b) r.p = clearBall(r.p, joint, 0.046 + r.h * 0.5)
  }
  M.loft(
    rings,
    12,
    { id, kind: surface.muscle, fib: Math.round((q.w * Math.PI * 2) / 0.0042), pen: q.pen * restLength(index, s) * 60, ta: q.ta, tb: q.tb },
    0.86,
  )
}
/** How many fibres a sheet shows across. */
function fibresOf(_index: number, _s: Side, rows: { p: V }[][]) {
  const row = rows[rows.length >> 1]
  let wide = 0
  for (let i = 1; i < row.length; i++) wide += len(sub(row[i].p, row[i - 1].p))
  return Math.round(clamp(wide, 0.03, 0.3) / 0.0042)
}

function head(k: Skeleton, M: Mesher) {
  const f = k.F.D
  const [rows, seg] = [64, 68]
  const g = (y: number, z: number, cy: number, cz: number, ry: number, rz: number) => Math.exp(-(((y - cy) / ry) ** 2) - ((z - cz) / rz) ** 2)
  const two = (y: number, z: number, cy: number, cz: number, ry: number, rz: number) => g(y, z, cy, cz, ry, rz) + g(y, z, cy, -cz, ry, rz)
  const P = (headShape ??= (() => {
    const shape: V[] = []
    for (let i = 0; i <= rows; i++) {
      const u = i / rows
      const a = Math.PI * (u - 0.1 * (Math.sin(2 * Math.PI * (u - 0.4)) + Math.sin(2 * Math.PI * 0.4)))
      const y = -Math.cos(a)
      const r = Math.max(0, Math.sin(a))
      const low = clamp(-y)
      const h = y < 0 ? (-0.106 * Math.tanh(-1.5 * y)) / 0.905 : y * 0.102
      const wide = 0.0725 * (1 - 0.17 * low ** 1.5 + 0.03 * clamp(y))
      const ahead = 0.088 * (1 - 0.05 * low)
      const behind = 0.097 * (1 - 0.42 * low ** 1.2)
      for (let j = 0; j <= seg; j++) {
        const q = (j / seg) * 2 * Math.PI
        const t = q - 0.6 * Math.sin(q)
        const c = Math.cos(t)
        const z = r * Math.sin(t) * wide
        const b = smooth((0.02 - h) / 0.054) * (1 - smooth((-0.034 - h) / 0.011))
        const wz = mix(0.0062, 0.0105, smooth((0.01 - h) / 0.045))
        let d = 0.0205 * b * Math.exp(-((z / wz) ** 2)) + 0.0055 * two(h, z, -0.037, 0.0105, 0.0055, 0.0055) // nose
        d +=
          -0.0105 * two(h, z, 0.003, 0.03, 0.0125, 0.0165) +
          0.0062 * two(h, z, 0.002, 0.031, 0.0085, 0.0125) -
          0.0022 * two(h, z, -0.0015, 0.031, 0.0018, 0.012) // sockets, closed lids
        d +=
          0.0052 * two(h, z, 0.021, 0.024, 0.0075, 0.019) -
          0.002 * g(h, z, 0.018, 0, 0.008, 0.007) +
          0.0045 * two(h, z, -0.024, 0.046, 0.014, 0.015) -
          0.0035 * two(h, z, -0.054, 0.043, 0.015, 0.012)
        d +=
          0.0052 * g(h, z, -0.0595, 0, 0.0048, 0.0165) +
          0.0056 * g(h, z, -0.0715, 0, 0.0052, 0.0145) -
          0.003 * g(h, z, -0.0655, 0, 0.0024, 0.019) -
          0.0035 * g(h, z, -0.0805, 0, 0.0045, 0.014) +
          0.0025 * g(h, z, -0.05, 0, 0.006, 0.014) // lips
        d += 0.0105 * g(h, z, -0.0945, 0, 0.0125, 0.018)
        shape.push([r * c * (c > 0 ? ahead : behind) + d * clamp(c) ** 0.7 * clamp(r * 2.2) + 0.02 * low ** 4, h, z])
      }
    }
    return shape
  })())
  const n = rows + 1
  const G = (i: number, j: number) => P[clamp(i, 0, n - 1) * (seg + 1) + ((j + seg) % seg)]
  headNormals ??= P.map((p, a) => {
    const [i, j] = [Math.floor(a / (seg + 1)), a % (seg + 1)]
    let N = cross(sub(G(i, j + 1), G(i, j - 1)), sub(G(i + 1, j), G(i - 1, j)))
    if (len(N) < 1e-12) N = p
    N = norm(N)
    return dot(N, p) < 0 ? mul(N, -1) : N
  })
  for (const [a, p] of P.entries()) {
    const N = headNormals[a]
    M.point(sum(f.o, mul(f.X, p[0]), mul(f.Y, p[1]), mul(f.Z, p[2])), sum(mul(f.X, N[0]), mul(f.Y, N[1]), mul(f.Z, N[2])))
    if (M.full) M.info.push((a % (seg + 1)) / seg, Math.floor(a / (seg + 1)) / rows, 0, surface.body, 0, 0, 0, 0)
  }
  M.grid(n, seg + 1)
  for (const s of sides) ear(k, M, s)
}
let headShape: V[] | undefined
let headNormals: V[] | undefined

function ear(k: Skeleton, M: Mesher, s: Side) {
  const N = mul(k.F.D.Z, s)
  const E = (x: number, y: number, z: number) => place(k, s, ['D', -0.012 + x * 0.95 - y * 0.18, -0.012 + y + x * 0.15, 0.0655 + z - x * 0.35])
  const ridge = (path: V[], w: number[], n = 14) =>
    M.loft(
      curve(
        path.map(([x, y, z], i) => ({ p: E(x, y, z), N, w: w[i] ?? w.at(-1), h: w[i] ?? w.at(-1) })),
        n,
      ),
      8,
      skin,
    )
  ridge(
    [
      [0.013, -0.002, 0.002],
      [0.013, 0.013, 0.004],
      [0.006, 0.026, 0.007],
      [-0.005, 0.029, 0.0095],
      [-0.0155, 0.02, 0.0115],
      [-0.0165, 0.004, 0.011],
      [-0.011, -0.012, 0.0085],
      [-0.004, -0.023, 0.006],
    ],
    [0.0026, 0.0034, 0.0038, 0.0038, 0.0036, 0.0034, 0.0036, 0.004],
    22,
  )
  ridge(
    [
      [-0.002, 0.019, 0.006],
      [-0.0085, 0.012, 0.0085],
      [-0.0085, -0.002, 0.0085],
      [-0.003, -0.012, 0.007],
      [0.004, -0.0145, 0.005],
    ],
    [0.0028, 0.0032, 0.0034, 0.0034, 0.003],
  )
  ridge(
    [
      [0.0125, 0.001, 0.0025],
      [0.011, -0.005, 0.0055],
      [0.009, -0.011, 0.003],
    ],
    [0.003, 0.0036, 0.003],
    8,
  )
  M.loft(
    [
      [-0.024, 0.002, 0.004],
      [-0.02, 0.008, 0.004],
      [-0.008, 0.0125, 0.0055],
      [0.008, 0.015, 0.006],
      [0.022, 0.011, 0.0055],
      [0.028, 0.003, 0.004],
    ].map(([y, w, h]) => ({ p: E(-0.002, y, 0.001), N, w, h })),
    12,
    skin,
  )
  M.loft(
    [
      [-0.03, 0.002],
      [-0.027, 0.0055],
      [-0.021, 0.0068],
      [-0.014, 0.004],
    ].map(([y, w]) => ({ p: E(-0.001, y, 0.0045), N, w, h: w * 0.7 })),
    10,
    skin,
  )
}

function foot(k: Skeleton, M: Mesher, s: Side) {
  const A = k.F[`A${s}`]
  const shoe = k.shoe[s]
  const up = mul(A.Y, -1)
  const Q = (x: number, y: number, z: number) => sum(A.o, mul(A.X, x), mul(A.Y, y), mul(A.Z, z))
  const [hx, hy, bx, by] = [dot(shoe.heel, A.X), dot(shoe.heel, A.Y), dot(shoe.ball, A.X), dot(shoe.ball, A.Y)]
  const sole = (x: number) => mix(hy, by, clamp((x - hx) / (bx - hx))) + 0.012
  const rows = [
    [hx - 0.012, 0.012, 0.012, 0.012],
    [hx - 0.004, 0.026, 0.021, 0.022],
    [hx + 0.025, 0.032, 0.036, 0.036],
    [0.012, 0.031, 0.043, 0.047],
    [0.05, 0.034, 0.031, 0.031],
    [0.09, 0.04, 0.021, 0.021],
    [bx, 0.043, 0.0145, 0.0145],
    [bx + 0.012, 0.042, 0.012, 0.012],
    [bx + 0.022, 0.039, 0.0085, 0.0095],
  ]
  // The foot bends at the ball: what is ahead of it goes on the way the toes do.
  const ahead = norm(sub(shoe.toe, shoe.ball))
  const over = norm(reject(up, ahead))
  const ball = add(Q(bx, by, 0), mul(A.Z, 0.002))
  M.loft(
    curve(
      rows.map(([x, w, h, lift]) =>
        x < bx
          ? { p: Q(x, sole(x) - lift, 0.002), N: up, w, h }
          : { p: sum(ball, mul(ahead, x - bx), mul(over, lift - 0.012)), N: x > bx ? over : norm(add(up, over)), w, h },
      ),
      18,
    ),
    18,
    skin,
    0.85,
  )
  const toes = [
    [-0.03, 0.0125, 0.058],
    [-0.0085, 0.0085, 0.056],
    [0.0075, 0.008, 0.05],
    [0.022, 0.0075, 0.043],
    [0.0355, 0.007, 0.034],
  ]
  for (const [z, r, l] of toes) {
    const o = sum(A.o, shoe.ball, mul(A.Z, z), mul(over, r - 0.012))
    M.loft(
      [
        [-0.4, 0.45], // (grows out of the foot, without an edge)
        [0.05, 0.96],
        [0.5, 0.92],
        [0.8, 1.02],
        [0.96, 0.75],
        [1, 0.1],
      ].map(([t, q]) => ({ p: sum(o, mul(ahead, t * l), mul(over, 0.004 * Math.sin(clamp(t) * 3))), N: over, w: r * q, h: r * q * 0.92 })),
      10,
      skin,
    )
  }
}

/** z across the palm (thumb side +), thickness and length of the four fingers. */
const fingers = [
  [0.029, 0.0088, 0.95],
  [0.0098, 0.009, 1.05],
  [-0.0095, 0.0086, 0.98],
  [-0.0275, 0.0076, 0.8],
]

const palmLength = (fist: boolean) => (fist ? 0.08 : 0.092)
/** The palm from the wrist to the knuckles: how far along, half its width and thickness, and where its middle is. */
function palm(fist: boolean) {
  const L = palmLength(fist)
  const sink = fist ? -0.0075 : 0
  return [
    [-0.012, 0.0235, 0.0155, 0],
    [0.008, 0.027, 0.0155, 0.35 * sink],
    [0.03, 0.036, 0.0165, 0.8 * sink],
    [0.055, 0.0405, 0.0145, sink],
    [L - 0.008, 0.0405, 0.012, sink],
    [L + 0.004, 0.036, 0.0085, sink],
  ]
}
/** The skin on the back of the hand (x of the wrist's frame), so far from the wrist and across. */
function backOfHand(fist: boolean, y: number, z: number) {
  const rows = palm(fist)
  const i = clamp(rows.findIndex((r) => r[0] > y) - 1, 0, rows.length - 2)
  const [a, b] = [rows[i], rows[i + 1]]
  const [, w, h, x] = a.map((v, j) => mix(v, b[j], clamp((y - a[0]) / (b[0] - a[0]))))
  return x - h * (1 - Math.min(1, Math.abs(z + 0.001) / w) ** 2.4) ** 0.42
}

function hand(k: Skeleton, M: Mesher, s: Side) {
  const o = k.o
  const of = <T>(v: T | ((s: Side) => T)) => (typeof v === 'function' ? (v as (s: Side) => T)(s) : v)
  const W = k.F[`W${s}`]
  const Q = (x: number, y: number, z: number) => sum(W.o, mul(W.X, x), mul(W.Y, y), mul(W.Z, z))
  const back = mul(W.X, -1)
  const grip = of(o.grip ?? 'bar')
  const fist = grip === 'bar'
  const tube = (path: V[], r: number[], seg = 9) =>
    M.loft(
      curve(
        path.map((p, j) => ({ p, N: back, w: r[j], h: r[j] * 0.94 })),
        13,
      ),
      seg,
      skin,
    )
  const L = palmLength(fist)
  M.loft(
    curve(
      palm(fist).map(([y, w, h, x]) => ({ p: Q(x, y, -0.001), N: back, w, h })),
      14,
    ),
    16,
    skin,
    0.82,
  )

  if (fist) {
    // Fingers closed round the bar: their joints on a circle about its axis.
    const { c, axis, palm: n } = k.hold[s]
    const az = mul(axis, Math.sign(dot(axis, W.Z)) || 1)
    const d = norm(reject(W.Y, axis))
    const r0 = of(o.rad ?? 0.0145)
    const on = (a: number, r: number, z: number) => sum(c, mul(az, z), mul(n, -cos(a) * r), mul(d, sin(a) * r))
    for (const [z, r] of fingers) {
      const q = r0 + r * 0.95
      tube(
        [on(28, q + 0.006, z), on(62, q + 0.006, z), on(112, q + 0.0025, z * 0.98), on(165, q + 0.001, z * 0.96), on(215, q, z * 0.95), on(238, q, z * 0.95)],
        [r * 1.05, r * 1.12, r, r * 0.95, r * 0.86, r * 0.3],
      )
    }
    const q = r0 + 0.0095
    tube(
      [
        Q(-0.002, 0.012, 0.02),
        on(-48, q + 0.012, 0.041),
        on(-105, q + 0.005, 0.043),
        on(-160, q + 0.002, 0.036),
        on(-205, q + 0.002, 0.027),
        on(-222, q + 0.002, 0.022),
      ],
      [0.012, 0.0125, 0.0108, 0.0098, 0.0088, 0.003],
    )
    tube([Q(0, 0, 0.014), Q(0.006, 0.02, 0.024), Q(0.002, 0.046, 0.03)], [0.008, 0.014, 0.007])
    return
  }
  const bend = of(o.fingers ?? (grip === 'tips' ? [10, 90, 30] : [0, 5, 5])) as [number, number, number]
  const splay = of(o.splay ?? (grip === 'tips' ? 0.25 : 1))
  for (const [z, r, l] of fingers) {
    // along the hand, a little to the side, bending towards the palm
    const side = norm(add(W.Y, mul(W.Z, z * 2.6 * splay)))
    const ways = [bend[0], bend[0] + bend[1], bend[0] + bend[1] + bend[2]].map((a) => add(mul(side, cos(a)), mul(W.X, sin(a))))
    const root = Q(0.004, L - 0.012, z)
    const first = add(root, mul(ways[0], 0.031 * l))
    const second = add(first, mul(ways[1], 0.026 * l))
    const pad = add(second, mul(ways[2], 0.018 * l))
    tube([root, at(root, first, 0.55), first, second, pad, add(pad, mul(ways[2], 0.011 * l))], [r * 1.05, r, r * 0.98, r * 0.92, r * 0.85, r * 0.3])
  }
  // The thumb: beside the palm, or across under it, against the fingers.
  const u = of(o.thumb ?? 0)
  const gap = of(o.rad ?? 0.0145)
  const tip = fingertip(bend)
  const beside: V[] = [
    [0.004, 0.012, 0.022],
    [0.004, 0.034, 0.044],
    [0.005, 0.047, 0.054],
    [0.006, 0.058, 0.061],
    [0.009, 0.076, 0.068],
    [0.009, 0.084, 0.071],
  ]
  // against what the fingers hold: its pad 2 × gap from theirs
  const px = tip[0] + 2 * gap + 0.0085
  const under: V[] = [
    [0.004, 0.012, 0.022],
    [0.012 + px * 0.25, 0.03, 0.036],
    [0.01 + px * 0.6, 0.046, 0.034],
    [px, 0.066, 0.026],
    [px, 0.092, 0.014],
    [px, 0.1, 0.011],
  ]
  tube(
    beside.map((p, i) => Q(...at(p, under[i], u))),
    [0.0125, 0.0125, 0.0112, 0.0105, 0.0095, 0.003],
  )
  tube([Q(0.004, 0.004, 0.014), Q(0.008, 0.022, 0.026), Q(0.006, 0.044, 0.038)], [0.008, 0.015, 0.007])
}

function gear(M: Mesher, g: Gear) {
  const kind = surface[g.mat]
  switch (g.kind) {
    case 'box': {
      const [N, T, Wide] = g.axes
      const [hx, hy, hz] = g.half
      const rings = (
        [
          [-1, 0],
          [-1, 0.75],
          [-0.92, 1],
          [0.92, 1],
          [1, 0.75],
          [1, 0],
        ] as const
      ).map(([f, q]) => ({
        p: add(g.c, mul(T, f < 0 ? -hy + (f + 1) * g.r * 12 : hy - (1 - f) * g.r * 12)),
        N,
        w: hz * (q === 0 ? 0.001 : 1) - (q === 0.75 ? g.r : 0),
        h: hx * (q === 0 ? 0.001 : 1) - (q === 0.75 ? g.r : 0),
      }))
      void Wide
      return M.hard(rings, T, 40, kind, 0.12)
    }
    case 'rod': {
      const d = sub(g.b, g.a)
      const l = len(d) / 2
      const r = g.r
      return M.lathe(
        at(g.a, g.b, 0.5),
        norm(d),
        [
          [0.0001, -l],
          [r * 0.8, -l],
          [r, -l + r * 0.2],
          [r, l - r * 0.2],
          [r * 0.8, l],
          [0.0001, l],
        ],
        kind,
        14,
      )
    }
    case 'disc': {
      const { r, h } = g
      const flat: [number, number][] = [
        [0.0001, -h],
        [r * 0.97, -h],
        [r, -h * 0.7],
        [r, h * 0.7],
        [r * 0.97, h],
        [0.0001, h],
      ]
      const dished: [number, number][] = [
        [0.0001, -h],
        [r * 0.25, -h],
        [r * 0.28, -h * 0.55],
        [r * 0.82, -h * 0.55],
        [r * 0.86, -h],
        [r * 0.97, -h],
        [r, -h * 0.7],
        [r, h * 0.7],
        [r * 0.97, h],
        [r * 0.86, h],
        [r * 0.82, h * 0.55],
        [r * 0.28, h * 0.55],
        [r * 0.25, h],
        [0.0001, h],
      ]
      return M.lathe(g.c, g.axis, g.dished ? dished : flat, kind, r > 0.1 ? 44 : 24)
    }
    case 'turned':
      return M.lathe(g.c, g.axis, g.profile, kind, 30)
    case 'line': {
      const N = steady(g.points)
      return M.loft(
        g.points.map((p) => ({ p, N, w: g.r, h: g.r })),
        9,
        { kind },
      )
    }
    case 'band': {
      const P = g.points
      const knots = P.map((p, i) => {
        const T = norm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]))
        return { p, N: norm(cross(T, reject(g.across, T))), w: g.w, h: g.h }
      })
      const rings = knots.flatMap((a, i) =>
        i ? [0.25, 0.5, 0.75, 1].map((t) => ({ ...a, p: at(knots[i - 1].p, a.p, t), N: norm(at(knots[i - 1].N, a.N, t)) })) : [a],
      )
      const end = (r: Ring) => ({ ...r, w: 0.0004, h: 0.0004 })
      return M.loft([end(rings[0]), ...rings, end(rings.at(-1)!)], 16, { kind }, 0.4)
    }
  }
}
/** A direction no part of a line runs along, to lay its rings by. */
function steady(points: V[]): V {
  const way = points.slice(1).map((p, i) => norm(sub(p, points[i])))
  const worst = (n: V) => Math.max(...way.map((w) => Math.abs(dot(w, n))))
  const all: V[] = [[0, 0, 1], [1, 0, 0], [0, 1, 0], norm([1, 0, 1]), norm([1, 1, 0]), norm([0, 1, 1]), norm([1, 1, 1]), norm([1, -1, 1])]
  return all.reduce((best, n) => (worst(n) < worst(best) - 0.02 ? n : best))
}
export { standard }
