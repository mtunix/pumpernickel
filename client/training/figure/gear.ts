// The equipment the figure uses, put together from simple shapes (types.ts, Gear). Every size is a real one, in metres.
import type { Axes, Gear, Material } from './types.ts'
import { type V, X, Y, Z, add, at, cos, cross, dot, front, lean, len, mix, mul, norm, reject, sin, spin, sub, sum } from './vec.ts'

export const level: Axes = [X, Y, Z]
/** A box's axes leaning ahead by so many degrees: its thickness (x), its length (y) and its width (z). */
export const tilted = (degrees: number): Axes => [front(degrees), lean(degrees), Z]
/** Axes with x along `ahead` and y as near to `up` as can be. */
export const axesOf = (ahead: V, up: V = Y): Axes => {
  const x = norm(ahead)
  const y = norm(reject(up, x))
  return [x, y, cross(x, y)]
}

type Extra = Partial<Pick<Gear, 'soft' | 'kg' | 'joins'>>
/** A box with half its size along each axis. */
export const box = (part: string, c: V, half: V, mat: Material = 'metal', axes: Axes = level, extra: Extra & { r?: number } = {}): Gear => {
  const { r = 0.004, ...rest } = extra
  return { kind: 'box', part, c, half, mat, axes, r, soft: mat === 'pad' || undefined, ...rest }
}
export const rod = (part: string, a: V, b: V, r: number, mat: Material = 'metal', extra: Extra = {}): Gear => ({ kind: 'rod', part, a, b, r, mat, ...extra })
export const disc = (part: string, c: V, axis: V, r: number, h: number, mat: Material = 'plate', extra: Extra & { dished?: boolean } = {}): Gear => ({
  kind: 'disc',
  part,
  c,
  axis: norm(axis),
  r,
  h,
  mat,
  ...extra,
})
export const line = (part: string, points: V[], r: number, mat: Material = 'cable', extra: Extra & { taut?: boolean } = {}): Gear => ({
  kind: 'line',
  part,
  points,
  r,
  mat,
  ...extra,
})
const turnedShape = (part: string, c: V, axis: V, profile: [number, number][], mat: Material): Gear => ({
  kind: 'turned',
  part,
  c,
  axis: norm(axis),
  profile,
  mat,
})

/** A barbell: 1.6 m drawn of its 2.2, with a plate a side of this radius (0.225: a full-size one; 0: the empty bar). */
export function barbell(
  c: V,
  { axis = Z, plate = 0.2, kg = plate ? 60 : 20, part = 'barbell' }: { axis?: V; plate?: number; kg?: number; part?: string } = {},
): Gear[] {
  const a = norm(axis)
  const o = (z: number) => add(c, mul(a, z))
  const parts: Gear[] = [rod(part, o(-0.56), o(0.56), 0.014, 'metal', { kg })]
  for (const s of [-1, 1]) {
    parts.push(rod(part, o(s * 0.55), o(s * 0.8), 0.0245), disc(part, o(s * 0.553), a, 0.034, 0.008, 'metal'))
    if (plate) parts.push(disc(part, o(s * 0.6), a, plate, 0.021, 'plate', { dished: true }), disc(part, o(s * 0.633), a, 0.036, 0.012, 'metal'))
  }
  return parts
}

/** A dumbbell with its handle's middle at c. */
export function dumbbell(c: V, axis: V, { kg = 14, size = 1, part = 'dumbbell' }: { kg?: number; size?: number; part?: string } = {}): Gear[] {
  const a = norm(axis)
  const r = 0.057 * size
  const h = 0.045 * size
  const head: [number, number][] = [
    [0.0001, -h],
    [r * 0.63, -h],
    [r * 0.95, -h * 0.7],
    [r, -h * 0.45],
    [r, h * 0.45],
    [r * 0.95, h * 0.7],
    [r * 0.63, h],
    [0.0001, h],
  ]
  const at0 = 0.067 + h
  return [
    rod(part, add(c, mul(a, -0.075)), add(c, mul(a, 0.075)), 0.0145, 'metal', { kg }),
    ...[-1, 1].map((s) => turnedShape(part, add(c, mul(a, s * at0)), a, head, 'plate')),
  ]
}
/** From a dumbbell's middle to the far face of its head, and the head's radius. */
export const dumbbellSize = { end: 0.157, r: 0.057 }

/** A kettlebell held by the handle at c: the ball hangs towards `down`, its handle lies along `axis`. */
export function kettlebell(c: V, down: V, axis: V, { kg = 16, part = 'kettlebell' }: { kg?: number; part?: string } = {}): Gear[] {
  const d = norm(down)
  const a = norm(reject(axis, d))
  const r = 0.088
  const p = (x: number, y: number) => sum(c, mul(a, x), mul(d, y))
  const ball = Array.from({ length: 13 }, (_, i): [number, number] => {
    const y = mix(-1, 0.86, i / 12)
    return [Math.max(0.0001, r * Math.sqrt(1 - y * y)), r * y]
  })
  return [
    turnedShape(part, p(0, 0.135), d, [...ball, [0.0001, r * 0.86]], 'plate'),
    line(
      part,
      [p(-0.058, 0.085), p(-0.064, 0.045), p(-0.052, 0.01), p(-0.03, 0), p(0, 0), p(0.03, 0), p(0.052, 0.01), p(0.064, 0.045), p(0.058, 0.085)],
      0.0145,
      'metal',
      { kg },
    ),
  ]
}

/** A flat bench with the top at `top`: along x (to lie on, `length` ahead and behind c) or, `across`, along z. */
export function bench(
  c: V,
  { top = 0.44, across = false, length = 1.2, part = 'bench' }: { top?: number; across?: boolean; length?: number; part?: string } = {},
): Gear[] {
  const [l, w]: [V, V] = across ? [Z, X] : [X, Z]
  const axes: Axes = [l, Y, across ? mul(w, -1) : w]
  const p = (a: number, y: number, b = 0) => sum([c[0], y, c[2]], mul(l, a), mul(w, b))
  const parts = [
    box(part, p(0, top - 0.035), [length / 2, 0.035, 0.14], 'pad', axes, { r: 0.012 }),
    box(part, p(0, top - 0.085), [length / 2 - 0.12, 0.015, 0.03], 'metal', axes),
  ]
  for (const s of [-1, 1]) {
    const x = s * (length / 2 - 0.17)
    parts.push(
      box(part, p(x, (top - 0.1) / 2 + 0.014), [0.022, (top - 0.1) / 2 - 0.014, 0.022], 'metal', axes),
      box(part, p(x, 0.014), [0.024, 0.014, 0.2], 'metal', axes),
    )
  }
  return parts
}

/**
 * An adjustable bench to sit and lean back on: the seat's middle at c on top, its back raised to `angle` degrees above
 * level (0 flat, 90 upright), behind the seat (towards -x). `seat`: how far the seat's front edge tips up, in degrees.
 */
export function adjustableBench(c: V, angle: number, { seat = 0, back = 0.8, part = 'bench' }: { seat?: number; back?: number; part?: string } = {}): Gear[] {
  const pad = 0.03
  const s: V = [cos(seat), sin(seat), 0] // along the seat, ahead
  const sn: V = [-sin(seat), cos(seat), 0]
  const b: V = [-cos(angle), sin(angle), 0] // up the back
  const bn: V = [sin(angle), cos(angle), 0]
  const hinge = add(c, mul(s, -0.17))
  const parts: Gear[] = [
    box(part, sum(c, mul(sn, -pad)), [0.16, pad, 0.14], 'pad', [s, sn, Z], { r: 0.012 }),
    box(part, sum(hinge, mul(b, back / 2 + 0.02), mul(bn, -pad)), [back / 2, pad, 0.14], 'pad', [mul(b, -1), bn, Z], { r: 0.012 }),
    box(part, [c[0] - 0.305, 0.03, c[2]], [0.565, 0.025, 0.03]),
    rod(part, [c[0], c[1] - 0.06, c[2]], [c[0], 0.04, c[2]], 0.024),
    rod(part, sum(hinge, mul(b, back * 0.55), mul(bn, -0.065)), [c[0] - 0.62, 0.05, c[2]], 0.02),
  ]
  for (const x of [0.24, -0.85]) parts.push(box(part, [c[0] + x, 0.02, c[2]], [0.03, 0.02, 0.17]))
  return parts
}

/** A sturdy box or step, its top at `top`, half its size ahead and to the side. */
export const step = (c: V, top: number, [x, z]: [number, number] = [0.2, 0.3], part = 'step'): Gear[] => [
  box(part, [c[0], top / 2, c[2]], [x, top / 2, z], 'wood', level, { r: 0.006 }),
]

/** A piece of wall whose face is at x, looking along `towards` (1: ahead, -1: back). */
export const wall = (x: number, towards: 1 | -1, { height = 2, width = 1, z = 0 }: { height?: number; width?: number; z?: number } = {}): Gear[] => [
  box('wall', [x - towards * 0.02, height / 2, z], [0.02, height / 2, width / 2], 'wall', level, { r: 0.003 }),
]

/** A table: its top at `top`, c its middle; half its size ahead and to the side. */
export function table(c: V, top: number, [x, z]: [number, number] = [0.35, 0.6], part = 'table'): Gear[] {
  const parts = [box(part, [c[0], top - 0.015, c[2]], [x, 0.015, z], 'wood')]
  for (const a of [-1, 1])
    for (const b of [-1, 1]) parts.push(box(part, [c[0] + a * (x - 0.04), (top - 0.03) / 2, c[2] + b * (z - 0.04)], [0.022, (top - 0.03) / 2, 0.022], 'wood'))
  return parts
}

/** A chair to put hands or feet on: the seat's top at `top`, its back towards `behind`. */
export function chair(c: V, { top = 0.45, behind = [-1, 0, 0] as V, part = 'chair' }: { top?: number; behind?: V; part?: string } = {}): Gear[] {
  const b = norm(behind)
  const w = cross(b, Y)
  const axes: Axes = [b, Y, w]
  const p = (x: number, y: number, z: number) => sum([c[0], y, c[2]], mul(b, x), mul(w, z))
  const parts = [box(part, p(0, top - 0.015, 0), [0.2, 0.015, 0.2], 'wood', axes)]
  for (const z of [-0.17, 0.17])
    parts.push(
      box(part, p(-0.17, (top - 0.03) / 2, z), [0.016, (top - 0.03) / 2, 0.016], 'wood', axes),
      box(part, p(0.18, (top + 0.4) / 2, z), [0.016, (top + 0.4) / 2, 0.016], 'wood', axes),
    )
  parts.push(box(part, p(0.18, top + 0.32, 0), [0.01, 0.07, 0.16], 'wood', axes))
  return parts
}

/** A pull-up bar along z at c. */
export const pullUpBar = (c: V, half = 0.7): Gear[] => [
  rod('pull-up bar', add(c, [0, 0, -half]), add(c, [0, 0, half]), 0.017),
  ...[-half, half].flatMap((z) => [
    rod('pull-up bar', [c[0], 0.02, z], [c[0], c[1] + 0.03, z], 0.022),
    rod('pull-up bar', [c[0] - 0.42, 0.02, z], [c[0] + 0.42, 0.02, z], 0.02),
  ]),
]

/** A weight plate, its flat sides along `axis`. */
export const plate = (c: V, axis: V, { r = 0.17, h = 0.018, kg = 10, part = 'plate' }: { r?: number; h?: number; kg?: number; part?: string } = {}): Gear[] => [
  disc(part, c, axis, r, h, 'plate', { kg, dished: true }),
]

/** Points on an arc about c, from `from` by so many degrees about the axis. */
export const arc = (from: V, c: V, axis: V, degrees: number, steps = 8): V[] =>
  Array.from({ length: steps + 1 }, (_, i) => add(c, spin(sub(from, c), axis, (degrees * i) / steps)))
export const lengthOf = (points: V[]) => points.slice(1).reduce((l, p, i) => l + len(sub(p, points[i])), 0)

/**
 * A weight stack that rises by `lift` on two guide rods, at c on the floor, its width along `across`; its stem's top is
 * where a cable is fixed.
 */
export function weightStack(
  c: V,
  lift: number,
  {
    across = Z,
    height = 1.5,
    plates = 11,
    picked = 5,
    part = 'station',
  }: { across?: V; height?: number; plates?: number; picked?: number; part?: string } = {},
): { gear: Gear[]; top: V } {
  const w = norm(across)
  const axes: Axes = [cross(Y, w), Y, w]
  const p = (y: number, z = 0) => sum([c[0], y, c[2]], mul(w, z))
  const gear: Gear[] = [-1, 1].map((s) => rod(part, p(0.02, s * 0.085), p(height, s * 0.085), 0.007, 'metal', { joins: ['stack'] }))
  for (let i = 0; i < plates; i++)
    gear.push(box('stack', p(0.052 + i * 0.041 + (i >= plates - picked ? lift : 0)), [0.055, 0.0185, 0.13], 'stack', axes, { joins: [part, 'stack', 'cable'] }))
  const y = 0.052 + (plates - 1) * 0.041 + 0.0185 + lift
  gear.push(rod('stack', p(y), p(y + 0.035), 0.011, 'metal', { joins: [part, 'cable'] }))
  return { gear, top: p(y + 0.03) }
}

/**
 * A cable station. The cable comes down inside the frame to `from`, round a wheel there that swivels to the pull, and
 * out to `end` (where the handle hangs on it). `facing`: the level direction the frame faces. The picked plates rise by
 * just as much as the cable has come out since `start` (the handle's place at t = 0): the cable never changes length.
 */
export function cableStation(
  from: V,
  end: V,
  start: V,
  { facing = [-1, 0, 0] as V, height = Math.max(2.1, from[1] + 0.3), part = 'station' }: { facing?: V; height?: number; part?: string } = {},
): Gear[] {
  const f = norm([facing[0], 0, facing[2]])
  const w = cross(Y, f)
  const R = 0.045
  const wrap = (to: V) => {
    const level = reject(sub(to, from), Y)
    const ahead = len(level) > 0.03 && dot(level, f) > -0.02 ? norm(level) : f
    const c = add(from, mul(ahead, R))
    const v = sub(to, c)
    const turn = (Math.atan2(dot(v, ahead), -v[1]) + Math.asin(R / Math.max(len(v), R))) * (180 / Math.PI)
    const round = arc(from, c, cross(ahead, Y), turn, 9)
    return { c, plane: cross(ahead, Y), points: [...round, to], out: (R * turn * Math.PI) / 180 + len(sub(to, round.at(-1)!)) }
  }
  const [now, first] = [wrap(end), wrap(start)]
  const back = (x: number, y: number, z = 0) => sum([from[0], y, from[2]], mul(f, -x), mul(w, z))
  const depth = 0.2
  const stack = weightStack(back(depth, 0), 0.012 + now.out - first.out, { across: w, height: height - 0.03, part })
  const top = back(depth / 2, height - 0.03 - depth / 2)
  const parts = [...stack.gear]
  for (const s of [-1, 1]) parts.push(rod(part, back(0.1, 0.03, s * 0.17), back(0.1, height, s * 0.17), 0.021))
  const axes: Axes = [f, Y, cross(f, Y)]
  parts.push(
    box(part, back(0.12, height), [0.13, 0.022, 0.2], 'metal', axes),
    box(part, back(0.1, 0.015), [0.18, 0.015, 0.23], 'metal', axes),
    rod(part, back(0.1, from[1] + 0.075, -0.17), back(0.1, from[1] + 0.075, 0.17), 0.013, 'metal', { joins: ['cable'] }),
    rod(part, back(0.1, from[1] + 0.075), back(-0.006, from[1] + 0.075), 0.011, 'metal', { joins: ['cable'] }),
    rod(part, back(0, from[1] + 0.085), back(0, from[1] + 0.03), 0.013, 'metal', { joins: ['cable', 'pulley'] }),
    disc('pulley', now.c, now.plane, R + 0.006, 0.009, 'plate', { joins: ['cable', part] }),
    disc('pulley', top, w, depth / 2 - 0.002, 0.009, 'plate', { joins: ['cable', part] }),
    line('cable', [stack.top, ...arc(back(depth, top[1]), top, cross(f, Y), -180, 12), ...now.points], 0.0042, 'cable', {
      taut: true,
      joins: ['pulley', 'handle', 'stack', part],
    }),
  )
  return parts
}

/** A straight handle through c along `axis`, held by a cable that comes from `from` through a stirrup. */
export function handle(
  c: V,
  axis: V,
  from: V,
  { half = 0.065, reach = 0.11, part = 'handle' }: { half?: number; reach?: number; part?: string } = {},
): { gear: Gear[]; eye: V } {
  const a = norm(axis)
  const d = norm(reject(sub(from, c), a))
  const eye = add(c, mul(d, reach))
  const e = (s: number) => add(c, mul(a, s * half))
  return {
    eye,
    gear: [
      rod(part, e(-1), e(1), 0.0145, 'metal', { joins: ['cable'] }),
      ...[-1, 1].map((s) => rod(part, e(s * 0.95), eye, 0.0055, 'metal', { joins: ['cable'] })),
    ],
  }
}

/** A bar of half length `half` through c along `axis`, hung from its middle on a cable coming from `from`. */
export function cableBar(c: V, axis: V, from: V, half = 0.3, part = 'handle'): { gear: Gear[]; eye: V } {
  const a = norm(axis)
  const d = norm(reject(sub(from, c), a))
  const eye = add(c, mul(d, 0.05))
  return {
    eye,
    gear: [
      rod(part, add(c, mul(a, -half)), add(c, mul(a, half)), 0.0145, 'metal', { joins: ['cable'] }),
      rod(part, c, eye, 0.008, 'metal', { joins: ['cable'] }),
    ],
  }
}

/** A rope's two ends from the eye to just past each hand. */
export function rope(eye: V, hands: { c: V; axis: V }[], part = 'handle'): Gear[] {
  return hands.flatMap(({ c, axis }) => {
    const a = norm(axis)
    const away = dot(a, sub(c, eye)) < 0 ? mul(a, -1) : a
    const end = add(c, mul(away, 0.062))
    return [
      line(part, [eye, at(eye, add(c, mul(away, -0.05)), 0.55), add(c, mul(away, -0.045)), c, end], 0.0125, 'cable', { joins: ['cable', part] }),
      turnedShape(
        part,
        add(end, mul(away, 0.012)),
        a,
        [
          [0.0001, -0.018],
          [0.02, -0.014],
          [0.021, 0.01],
          [0.0001, 0.016],
        ],
        'plate',
      ),
    ]
  })
}

/** How thick a band is when its w stays: rubber keeps its volume, so it gets thinner and narrower as it gets longer. */
export function rubber(length: number, slack: number, w = 0.02, h = 0.0022) {
  const thin = Math.sqrt(slack / Math.max(length, slack))
  return { w: w * thin, h: h * thin }
}
/** A band through points, tight; `slack`: its length unstretched (every pose must be longer). */
export function band(
  points: V[],
  slack: number,
  { across = Y, w = 0.02, part = 'band', joins = [] as string[] }: { across?: V; w?: number; part?: string; joins?: string[] } = {},
): Gear {
  const length = points.slice(1).reduce((l, p, i) => l + len(sub(p, points[i])), 0)
  return { kind: 'band', part, points, ...rubber(length, slack, w), slack, across, mat: 'band', joins: ['anchor', 'handle', ...joins] }
}
/** What a band is fixed to: a ring at c on a slim post that is bolted to the floor. */
export function anchor(c: V, { height = Math.max(c[1] + 0.12, 0.3), away = X }: { height?: number; away?: V } = {}): Gear[] {
  const a = norm([away[0], 0, away[2]])
  const post = add(c, mul(a, 0.045))
  return [
    rod('anchor', [post[0], 0.02, post[2]], [post[0], height, post[2]], 0.024, 'metal', { joins: ['band'] }),
    rod('anchor', c, post, 0.008, 'metal', { joins: ['band'] }),
    disc('anchor', [post[0], 0.006, post[2]], Y, 0.13, 0.006, 'metal'),
    // bolted down: a pull at chest height would tip a post that only stands there
    ...[45, 135, 225, 315].map((turn) => {
      const [x, z] = [post[0] + 0.095 * cos(turn), post[2] + 0.095 * sin(turn)]
      return disc('anchor', [x, 0.018, z], Y, 0.014, 0.008, 'plate')
    }),
  ]
}

/** A gymnastic ring held at c, hung on a strap from `up`; it lies in the plane of the hand's `axis` and the strap. */
export function ring(c: V, axis: V, up: V, part = 'rings'): Gear[] {
  const d = norm(sub(up, c))
  const a = norm(reject(axis, d))
  const r = 0.105
  const middle = add(c, mul(d, r))
  const points = Array.from({ length: 25 }, (_, i) => sum(middle, mul(a, Math.sin((i / 24) * 2 * Math.PI) * r), mul(d, -Math.cos((i / 24) * 2 * Math.PI) * r)))
  return [
    line(part, points, 0.0145, 'wood'),
    { kind: 'band', part, points: [add(c, mul(d, 2 * r)), at(add(c, mul(d, 2 * r)), up, 0.5), up], w: 0.014, h: 0.0015, across: a, slack: 0, mat: 'cable' },
  ]
}
