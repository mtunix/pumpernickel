// Fingers, wrists and hanging on: grip and wrist exercises, and bouldering.
import { bench, box, disc, dumbbell, line, pullUpBar, rod, step } from '../gear.ts'
import { fingertip, place, size } from '../skeleton.ts'
import { hang, onBall, plant } from '../stance.ts'
import type { Foot, Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { type V, X, Y, Z, add, clamp, cos, cross, mix, mul, norm, reach, reject, sin, smooth, sub, sum, table } from '../vec.ts'

const flexors = ['Flexor digitorum', 'Flexor carpi radialis', 'Flexor carpi ulnaris']
const standing = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' } as const

/** From 0 to 1 between two moments, evenly but for a soft start and end. */
function ramp(t: number, from: number, to: number, soft = 0.2) {
  const x = clamp((t - from) / (to - from))
  const speed = 1 / (1 - soft)
  if (x < soft) return (speed * x * x) / (2 * soft)
  if (x > 1 - soft) return 1 - (speed * (1 - x) ** 2) / (2 * soft)
  return speed * (x - soft / 2)
}

// ---- hanging ----

/** The hangboard's edges: how deep each is, and how far its top is below the board's top. */
const edges = { jug: { deep: 0.045, down: 0.03 }, small: { deep: 0.02, down: 0.135 } }
/** A hangboard with its face at x: screwed to a panel that two posts hold out over the figure, which faces it. */
function hangboard(x: number, top: number): Gear[] {
  const part = 'hangboard'
  const parts = [
    box(part, [x + 0.012, top - 0.09, 0], [0.012, 0.09, 0.29], 'wood', undefined, { r: 0.004 }),
    ...Object.values(edges).map(({ deep, down }) => box(part, [x - deep / 2, top - down - 0.014, 0], [deep / 2, 0.014, 0.29], 'wood', undefined, { r: 0.005 })),
    box('frame', [x + 0.034, top - 0.09, 0], [0.01, 0.13, 0.33], 'metal'),
  ]
  for (const z of [-0.22, 0.22])
    parts.push(
      box('frame', [x + 0.24, top - 0.02, z], [0.2, 0.02, 0.02], 'metal'),
      box('frame', [x + 0.24, top - 0.18, z], [0.2, 0.02, 0.02], 'metal'),
      box('frame', [x + 0.45, (top + 0.02) / 2, z], [0.024, (top + 0.02) / 2, 0.024], 'metal'),
      box('frame', [x + 0.16, 0.02, z * 1.5], [0.5, 0.02, 0.025], 'metal'),
    )
  parts.push(box('frame', [x + 0.45, 0.02, 0], [0.025, 0.02, 0.33], 'metal'))
  return parts
}
/** Where the fingertips lie on one of its edges. */
const onEdge = (x: number, top: number, edge: keyof typeof edges, z: number): V => [x - edges[edge].deep * 0.55, top - edges[edge].down, z]

const halfCrimp: [number, number, number] = [12, 84, -6]
const board = { x: 0.07, top: 2.4 }
/** Hanging by the fingers from the small edge: arms straight, shoulders active, knees a little bent. */
const fingerHang: Omit<Pose, 'gear' | 'leg'> = {
  pel: [0, 1.09, 0],
  p: 2,
  bend: 3,
  head: -4,
  drop: 0.02,
  grip: 'tips',
  fingers: halfCrimp,
  thumb: 0.15,
  palm: () => X,
  hand: (s) => onEdge(board.x, board.top, 'small', s * 0.17),
  elbow: (s) => [-0.3, 0, s],
}

// ---- walking ----

/** A value that goes round through evenly spaced ones. */
function round(values: number[], u: number) {
  const n = values.length
  const x = (((u % 1) + 1) % 1) * n
  const i = Math.floor(x)
  const f = x - i
  const [a, b, c, d] = [-1, 0, 1, 2].map((j) => values[(i + j + n) % n])
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
}
/** The share of a step's round that the foot is on the floor, and how far it slides back in it. */
const [onFloor, stride] = [0.6, 0.34]
/** A walking foot at u of its round: on the floor until `onFloor`, sliding back evenly, then swung ahead. */
function walking(u: number, z: number): Foot {
  const w = ((u % 1) + 1) % 1
  const swing = (w - onFloor) / (1 - onFloor)
  const speed = (stride / onFloor) * (1 - onFloor)
  // the swing leaves and lands as fast as the floor goes by
  const back = w < onFloor ? (stride * w) / onFloor : stride + speed * swing - (stride + speed) * swing * swing * (3 - 2 * swing)
  // how far the foot is tipped toes down
  const tip = round([-7, 0, 0, 0, 6, 17, 32, 42, 18, -5], w)
  const lift = Math.max(0, round([0, 0, 0, 0, 0, 0, 0, 0.03, 0.036, 0.02], w)) * (w > onFloor ? smooth(swing * 8) : 0)
  const [ahead, down]: [V, V] = [
    [cos(tip), -sin(tip), 0],
    [-sin(tip), -cos(tip), 0],
  ]
  // on the floor the toes stay flat while the heel comes up
  const toes = tip > 0 ? tip * (w > onFloor ? smooth(swing * 3) : 0) : tip
  // toes up it stands on the heel: rounded a little, or the foot would jerk in the air as it tips over
  const heelDown = (Math.hypot(sin(tip), 0.03) - sin(tip) - 0.03) / 2
  const ball: V = [0.235 - back, 0.013 + lift + 0.177 * (w > onFloor || tip < 0 ? Math.max(0, heelDown) : 0), z]
  const ankle = sum(ball, mul(ahead, -0.125), mul(down, -0.06))
  return {
    ankle,
    ball: sub(ball, ankle),
    toe: sub(sum(ball, [0.06 * cos(toes), -0.06 * sin(toes), 0], [-0.006 * sin(toes), -0.006 * cos(toes), 0]), ankle),
    heel: add(mul(ahead, -0.052), mul(down, 0.061)),
  }
}

/** The fingers flat on what they pinch, along the hand. */
const flatPinch: [number, number, number] = [22, -8, -10]

// ---- sitting with the forearms on the thighs ----

const seat = 0.4
/** Seated on a bench, bent over; the wrists just past the knees, where the hands are free to move. */
const seated: Pick<Pose, 'pel' | 'p' | 'bend' | 'head' | 'foot' | 'knee'> = {
  pel: [0, seat + 0.112, 0],
  p: 30,
  bend: 14,
  head: 38,
  foot: (s) => plant(s, [0.4, 0, s * 0.19], { out: 10 }),
  knee: (s) => [0.4, 1, s * 0.14],
}
const wristOver = (s: Side): V => [0.475, 0.585, s * 0.185]
const elbowOut = (s: Side): V => [-1, -0.35, s * 0.3]
const seatBench = () => bench([-0.03, 0, 0], { top: seat, across: true, length: 0.9 })

/** The three finger joints closed round a handle: `c` its middle in the hand's plane, `r` from there to the fingers' middle. */
function closedRound([x, y]: [number, number], r: number): [number, number, number] {
  let [px, py] = [0.004, 0.08]
  let last = 0
  return [0.031, 0.026, 0.029].map((length, i) => {
    const [dx, dy] = [x - px, y - py]
    const angle = (Math.atan2(dx, dy) - Math.asin(Math.min(1, r / Math.hypot(dx, dy)))) * (180 / Math.PI)
    // (a finger curls on past pointing back at the wrist, where the angle starts again from the other side)
    const bend = clamp(((angle - last + 540) % 360) - 180, 0, [90, 105, 75][i])
    last += bend
    px += length * sin(last)
    py += length * cos(last)
    return bend
  }) as [number, number, number]
}

// ---- the band round the fingertips ----

/** The right hand's fingers from close together to wide open. */
const opened = (t: number) => ({
  fingers: (s: Side): [number, number, number] => (s > 0 ? [mix(38, -6, t), mix(38, 8, t), mix(22, 4, t)] : [4, 8, 6]),
  splay: (s: Side) => (s > 0 ? mix(0.1, 2.1, t) : 1),
  thumb: (s: Side) => (s > 0 ? mix(0.9, 0, t) : 0),
})
/** A rubber band round the outside of the right hand's five fingertips. */
function rubberBand(k: Skeleton, t: number): Gear {
  const { fingers, splay, thumb } = opened(t)
  const [a, b, c] = fingers(1)
  const tips = [
    [0.029, 0.0088, 0.95],
    [0.0098, 0.009, 1.05],
    [-0.0095, 0.0086, 0.98],
    [-0.0275, 0.0076, 0.8],
  ].map(([z, r, long]): { p: V; r: number } => {
    // as the hand is built (mesh.ts): each finger along the hand and a little to its side, bent towards the palm
    const side = norm([0, 1, z * 2.6 * splay(1)])
    const p = [
      [a, 0.031],
      [a + b, 0.026],
      [a + b + c, 0.02],
    ].reduce<V>((p, [angle, length]) => add(p, add(mul(side, cos(angle) * length * long), [sin(angle) * length * long, 0, 0])), [0.004, 0.08, z])
    return { p, r: r * 0.86 }
  })
  const under = fingertip([a, b, c])[0] + 2 * 0.012 + 0.0085
  const u = thumb(1)
  tips.push({ p: [mix(0.009, under, u), mix(0.078, 0.092, u), mix(0.068, 0.014, u)], r: 0.0092 })
  const middle = mul(sum(...tips.map(({ p }) => p)), 1 / tips.length)
  // round the outside of each fingertip in three points
  const points = tips.flatMap(({ p, r }, i) => {
    const [before, after] = [tips[(i + 4) % 5].p, tips[(i + 1) % 5].p]
    const out = norm(sub(p, middle))
    const along = norm(sub(after, before))
    return [-0.7, 0, 0.7].map((x) => sum(p, mul(out, (r + 0.001) * Math.sqrt(1 - x * x)), mul(along, (r + 0.001) * x)))
  })
  const spots = [...points, points[0]].map(([x, y, z]) => place(k, 1, ['W', x, y, z]))
  return line('rubber band', spots, 0.0016, 'band')
}

// ---- bouldering ----

/** How far the wall leans over, and where it stands. */
const overhang = 12
const wallFoot: V = [0.56, 0, 0]
const upWall: V = [-sin(overhang), cos(overhang), 0]
const offWall: V = [-cos(overhang), -sin(overhang), 0]
/** A point of the wall: `u` metres up along it, `z` to the right, `d` off it. */
const onWall = (u: number, z: number, d = 0) => sum(wallFoot, mul(upWall, u), [0, 0, z], mul(offWall, d))

type Limb = 'hand R' | 'hand L' | 'foot R' | 'foot L'
type Spot = [number, number]
/** The boulder: where hands and feet start, and the moves, one limb at a time, up to both hands on the last hold. */
const start: Record<Limb, Spot> = { 'hand L': [1.98, -0.2], 'hand R': [2.05, 0.24], 'foot L': [0.3, -0.22], 'foot R': [0.32, 0.26] }
const route: { limb: Limb; to: Spot }[] = [
  { limb: 'foot R', to: [0.62, 0.28] },
  { limb: 'hand R', to: [2.28, 0.2] },
  { limb: 'foot L', to: [0.7, -0.22] },
  { limb: 'hand L', to: [2.42, -0.2] },
  { limb: 'foot R', to: [0.97, 0.13] },
  { limb: 'hand R', to: [2.66, 0.06] },
  { limb: 'hand L', to: [2.66, -0.06] },
]
/** The part of its turn in which a limb is on its way. */
const [leaves, arrives] = [0.12, 0.88]
/** Where a limb is on the wall, and how far on its way between two holds (0 to 1). */
function limbAt(limb: Limb, t: number) {
  let [u, z] = start[limb]
  let way = 0
  for (const [i, move] of route.entries()) {
    if (move.limb !== limb) continue
    const x = clamp((t * route.length - i - leaves) / (arrives - leaves))
    // off the wall and up first, then in onto the next hold from above
    const up = smooth(x / 0.72)
    ;[u, z] = [mix(u, move.to[0], up), mix(z, move.to[1], up)]
    way = Math.max(way, Math.sin(Math.PI * x) ** 2)
  }
  return { u, z, way }
}
/** When a limb is on a hold. */
function holding(limb: Limb): [string, number, number][] {
  const n = route.length
  const all: [string, number, number][] = []
  let from = 0
  for (const [i, move] of route.entries())
    if (move.limb === limb) {
      all.push(['hold', from, (i + leaves) / n])
      from = (i + arrives) / n
    }
  return [...all, ['hold', from, 1]]
}

/** A climbing hold sticking out of the wall by r: flat on top, round below. */
const hold = ([u, z]: Spot, r: number, mat: Gear['mat'] = 'color', part = 'hold'): Gear => ({
  kind: 'turned',
  part,
  c: onWall(u, z),
  axis: upWall,
  profile: [
    [0.0001, -r * 0.95],
    [r * 0.42, -r * 0.86],
    [r * 0.78, -r * 0.55],
    [r * 0.97, -r * 0.2],
    [r, -0.004],
    [r * 0.95, 0],
    [0.0001, 0],
  ],
  mat,
  joins: ['wall'],
})
function climbingWall(): Gear[] {
  const others: [Spot, number, Gear['mat']][] = [
    [[0.75, -0.56], 0.05, 'band'],
    [[1.25, -0.58], 0.06, 'plate'],
    [[1.5, 0.56], 0.055, 'band'],
    [[1.75, -0.55], 0.06, 'band'],
    [[2.05, 0.58], 0.05, 'plate'],
    [[2.55, -0.5], 0.055, 'plate'],
    [[2.5, 0.48], 0.06, 'band'],
    [[0.9, 0.6], 0.055, 'plate'],
  ]
  const spots = (limb: string, last: number) =>
    [start[`${limb} L` as Limb], start[`${limb} R` as Limb], ...route.filter((move) => move.limb.startsWith(limb)).map(({ to }) => to)].slice(0, last)
  return [
    // thick enough for the holds, which are whole round shapes sunk in half
    box('wall', onWall(1.43, 0, -0.045), [0.045, 1.43, 0.75], 'wall', [mul(offWall, -1), upWall, Z]),
    box('mat', [0, 0.07, 0], [0.5, 0.07, 0.75], 'pad', undefined, { r: 0.02 }),
    ...spots('hand', 4).map((spot) => hold(spot, 0.062)),
    ...spots('foot', 5).map((spot) => hold(spot, 0.07)),
    // the last hold has room for both hands
    ...[-0.07, 0, 0.07].map((z) => hold([2.66, z], 0.062)),
    ...others.map(([spot, r, mat]) => hold(spot, r, mat, 'other holds')),
  ]
}

export const grips: Record<string, Move> = {
  'dead-hang': {
    kind: 'hold',
    yaw: 58,
    pitch: 4,
    main: flexors,
    help: [],
    held: 'the pull-up bar',
    touch: { 'hand L': 'pull-up bar', 'hand R': 'pull-up bar' },
    pose(t) {
      const bar: V = [0, 2.26, 0]
      return {
        pel: [0, 1.114, 0],
        p: 2,
        head: 0,
        drop: 0.022,
        breath: t,
        palm: () => X,
        axis: () => Z,
        rad: 0.017,
        hand: (s) => [bar[0], bar[1], s * 0.24],
        elbow: (s) => [-0.3, 0, s],
        leg: (s) => [
          [0.1, -1, s * 0.03],
          [-0.12, -1, 0],
        ],
        flex: 38,
        gear: () => pullUpBar(bar),
      }
    },
  },
  'max-hang': {
    kind: 'hold',
    frame: { at: [0.05, 1.88, 0], size: 1.2 },
    yaw: -28,
    pitch: 4,
    main: ['forearms'],
    help: [],
    held: 'the hangboard',
    touch: { 'hand L': 'hangboard', 'hand R': 'hangboard' },
    pose(t) {
      return {
        ...fingerHang,
        breath: t,
        leg: (s) => [
          [0.16, -1, s * 0.03],
          [-0.35, -1, 0],
        ],
        flex: 40,
        gear: () => hangboard(board.x, board.top),
      }
    },
  },
  'light-hang': {
    kind: 'hold',
    yaw: -28,
    pitch: 4,
    main: ['forearms'],
    help: [],
    held: 'the hangboard, a little',
    touch: { ...standing, 'hand L': 'hangboard', 'hand R': 'hangboard' },
    pose(t) {
      const top = 2.1
      return {
        ...fingerHang,
        pel: [-0.03, 0.88, 0],
        drop: 0.005,
        breath: t,
        fingers: [22, 58, 12],
        hand: (s) => add(onEdge(board.x, top, 'jug', s * 0.2), [0.012, 0, 0]),
        foot: (s) => plant(s, [-0.05, 0, s * 0.12], { out: 10 }),
        knee: (s) => [1, 0, s * 0.15],
        gear: () => hangboard(board.x, top),
      }
    },
  },
  'hangboard-repeater': {
    kind: 'loop',
    seconds: 10.8, // 7 with the hands on the edge
    keys: 60,
    yaw: -28,
    pitch: 4,
    main: ['forearms'],
    help: [],
    held: 'the hangboard, or the step',
    touch: {
      'hand L': [['hangboard', 0, 0.64]],
      'hand R': [['hangboard', 0, 0.64]],
      'ball L': [['step', 0.65, 1]],
      'ball R': [['step', 0.65, 1]],
    },
    pose(t) {
      // The feet come down, the bent fingers lift back off the edge, and only then the arms go down to the sides; the
      // same way back, and the feet leave the step once the fingers are on the edge.
      const stood = ramp(t, 0.57, 0.64) + 1 - ramp(t, 0, 0.07)
      const away = ramp(t, 0.64, 0.675) - ramp(t, 0.965, 1)
      const down = ramp(t, 0.665, 0.8, 0.1) - ramp(t, 0.845, 0.98, 0.1)
      const shake = 0.16 * smooth((down - 0.92) / 0.08) * Math.sin((2 * Math.PI * (t - 0.8225)) / 0.07)
      const top = 0.16
      return {
        ...fingerHang,
        pel: [-0.085 * away, 1.09 - 0.004 * stood, 0],
        drop: mix(0.02, 0, away),
        fingers: [mix(12, 22, down), mix(84, 32, down), mix(-6, 18, down)],
        hand: undefined,
        palm: (s) => [cos(45 * down), 0, -s * sin(45 * down)],
        arm: (s, k) => {
          const tip = fingertip(halfCrimp)
          const on = add(onEdge(board.x, board.top, 'small', s * 0.17), [-0.085 * away, 0.018 * away, 0])
          const { middle, end } = reach(k.sh(s), sub(on, [tip[0], tip[1], -s * tip[2]]), [-0.3, 0, s], size.arm, size.fore)
          // out to the side and down, the elbow a little before the hand
          const turned = (from: V, to: number, ahead: number, share: number): V => {
            const angle = mix(Math.atan2(s * from[2], from[1]) * (180 / Math.PI), to, share)
            return [mix(from[0], ahead, down) + 0.3 * Math.sin(Math.PI * down), cos(angle), s * sin(angle)]
          }
          return [turned(norm(sub(middle, k.sh(s))), 168, 0.04, down), turned(norm(sub(end, middle)), 168, 0.32, down - 0.05 * Math.sin(Math.PI * down))]
        },
        // the loose hands shaken a little
        point: (s, k) => add(k.F[`F${s}`].Y, [0, 0, s * shake]),
        foot: (s) => {
          // the toes leave the step last, and stay clear of it
          const tip = mix(58, 0, stood)
          const [ahead, down]: [V, V] = [
            [cos(tip), -sin(tip), 0],
            [-sin(tip), -cos(tip), 0],
          ]
          return {
            ankle: [mix(-0.24, -0.05, stood), top + 0.007 + 0.185 * sin(tip) + 0.066 * cos(tip) + 0.03 * (1 - stood), s * mix(0.06, 0.1, stood)],
            ball: add(mul(ahead, 0.125), mul(down, 0.06)),
            toe: add(mul(ahead, 0.185), mul(down, 0.066)),
            heel: add(mul(ahead, -0.052), mul(down, 0.061)),
          }
        },
        elbow: undefined,
        knee: (s) => [1, 0, s * 0.1],
        gear: () => [...hangboard(board.x, board.top), ...step([-0.02, 0, 0], top, [0.19, 0.24])],
      }
    },
  },

  'farmers-carry': {
    kind: 'loop',
    seconds: 1.15,
    yaw: 38,
    pitch: 8,
    main: ['forearms'],
    help: ['abs', 'obliques'],
    // the left foot is in the air, then the right one
    steps: [
      [0.1, 0.5],
      [0.6, 1],
    ],
    touch: {
      'hand L': 'dumbbell L',
      'hand R': 'dumbbell R',
      // each foot lands on its heel, and leaves from its ball
      'heel R': [['floor', 0, 0.3]],
      'heel L': [['floor', 0.5, 0.8]],
      'ball R': [['floor', 0.075, 0.58]],
      'ball L': [
        ['floor', 0, 0.08],
        ['floor', 0.575, 1],
      ],
    },
    pose(t) {
      const wave = (shift: number) => Math.cos(2 * Math.PI * (t - shift))
      const of = (s: Side) => (s > 0 ? t : t + 0.5)
      return {
        // over the foot that stands: the right one's middle is at 0.3
        pel: [0.01, 0.912 - 0.008 * Math.cos(4 * Math.PI * (t - 0.05)), 0.02 * wave(0.3)],
        p: 3,
        turn: 4 * wave(0.55),
        twist: -5 * wave(0.55),
        head: 1,
        look: 0,
        blade: -5,
        drop: 0.006,
        palm: (s) => [0, 0, -s],
        axis: () => X,
        hand: (s, k) => hang(k, s, k.sh(s)[0] + 0.012 * s * wave(0.05), k.sh(s)[2] + s * 0.12, 0.618),
        elbow: () => [-1, 0, 0],
        foot: (s) => walking(of(s), s * 0.055),
        knee: (s) => [1, 0, s * 0.06],
        gear: (k) => ([-1, 1] as const).flatMap((s, i) => dumbbell(k.hands[i], X, { kg: 28, size: 1.2, part: `dumbbell ${s > 0 ? 'R' : 'L'}` })),
      }
    },
  },
  'plate-pinch': {
    kind: 'hold',
    yaw: 48,
    pitch: 8,
    main: ['forearms'],
    help: [],
    touch: { ...standing, 'hand L': 'plates', 'hand R': 'plates' },
    pose(t) {
      const half = 0.021 // of the two plates together
      return {
        pel: [0, 0.922, 0],
        p: 0,
        head: 0,
        blade: -4,
        breath: t,
        grip: 'tips',
        fingers: flatPinch,
        thumb: 1,
        rad: half - 0.001,
        palm: (s) => [0, 0, -s],
        arm: (s) => [
          [0.02, -1, s * 0.26],
          [0.05, -1, s * 0.12],
        ],
        point: (s) => [0.02, -1, s * 0.05],
        foot: (s) => plant(s, [0, 0, s * 0.12], { out: 12 }),
        knee: (s) => [1, 0, s * 0.2],
        gear: (k) =>
          ([-1, 1] as const).flatMap((s) => {
            const { c, palm } = k.hold[s]
            const across = norm(palm)
            const down = norm(reject([0, -1, 0], across))
            const middle = sum(c, mul(across, half), mul(down, 0.042))
            return [-1, 1].flatMap((side) => {
              const o = add(middle, mul(across, side * half * 0.5))
              return [disc('plates', o, across, 0.11, half * 0.5 - 0.0005, 'plate', { kg: 5 }), disc('plates', o, across, 0.026, half * 0.5 + 0.0005, 'metal')]
            })
          }),
      }
    },
  },
  'pinch-block-lift': {
    kind: 'lift',
    seconds: 9.5, // most of it held at the top
    rest: 5.5,
    yaw: 40,
    pitch: 8,
    one: 1,
    main: ['forearms'],
    help: [],
    touch: { ...standing, 'hand R': 'pinch block' },
    pose(t) {
      const half = 0.025
      return {
        pel: [mix(-0.179, -0.015, t), mix(0.865, 0.915, t), 0],
        p: mix(24, 5, t),
        head: mix(12, 2, t),
        grip: (s) => (s > 0 ? 'tips' : 'flat'),
        fingers: (s) => (s > 0 ? flatPinch : [10, 15, 10]),
        thumb: (s) => (s > 0 ? 1 : 0),
        rad: half - 0.001,
        palm: (s) => [0, 0, -s],
        point: (s) => (s > 0 ? [0.03, -1, 0.05] : undefined),
        arm: (s) => [
          [0.02, -1, s * 0.29],
          [0.06, -1, s * 0.19],
        ],
        foot: (s) => plant(s, [0, 0, s * 0.1], { out: 6 }),
        knee: (s) => [1, 0, s * 0.08],
        gear: (k) => {
          const { c, palm } = k.hold[1]
          const across: V = [0, 0, Math.sign(palm[2])]
          const middle = sum(c, mul(across, half), [0, 0.022, 0])
          const at = (y: number): V => add(middle, [0, y, 0])
          // the pin's top: at the start the lowest plate stands on the floor, the strap just tight
          const pin = -0.4026
          return [
            box('pinch block', middle, [half, 0.05, 0.07], 'wood', [across, Y, cross(across, Y)], { r: 0.004 }),
            rod('pinch block', at(-0.05), at(-0.075), 0.006),
            line('weight', [at(-0.07), at(pin)], 0.004, 'cable', { taut: true, joins: ['pinch block'] }),
            rod('weight', at(pin), at(pin - 0.24), 0.012),
            ...[0, 1, 2].map((i) => disc('weight', at(pin - 0.225 + i * 0.037), Y, 0.1, 0.018, 'plate', { kg: 5, dished: true })),
          ]
        },
      }
    },
  },

  'reverse-wrist-curl': {
    kind: 'lift',
    frame: { at: [0.42, 0.62, 0], size: 0.75 },
    yaw: 40,
    pitch: 24,
    main: ['Extensor carpi radialis', 'Extensor digitorum', 'Extensor carpi ulnaris'],
    help: [],
    touch: { ...standing, 'forearm L': 'thigh L', 'forearm R': 'thigh R', hips: 'bench', 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      const a = mix(-52, 46, t)
      const [point, palm]: [V, V] = [
        [cos(a), sin(a), 0],
        [sin(a), -cos(a), 0],
      ]
      return {
        ...seated,
        palm: () => palm,
        point: () => point,
        axis: () => Z,
        hand: (s) => sum(wristOver(s), mul(point, 0.075), mul(palm, 0.02)),
        elbow: elbowOut,
        gear: (k) => [...seatBench(), ...k.hands.flatMap((c) => dumbbell(c, Z, { kg: 5, size: 0.7 }))],
      }
    },
  },
  'wrist-curl': {
    kind: 'lift',
    frame: { at: [0.42, 0.62, 0], size: 0.75 },
    yaw: 66,
    pitch: 28,
    main: flexors,
    help: [],
    touch: { ...standing, 'forearm L': 'thigh L', 'forearm R': 'thigh R', hips: 'bench', 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      // first the fingers roll the dumbbell up into the palm, then the wrists curl
      const rolled = smooth(t / 0.55)
      const a = mix(-52, 55, smooth((t - 0.15) / 0.85))
      const middle: [number, number] = [mix(0.029, 0.034, rolled), mix(0.128, 0.082, rolled)]
      const fingers = closedRound(middle, 0.0235)
      const [point, palm]: [V, V] = [
        [cos(a), sin(a), 0],
        [-sin(a), cos(a), 0],
      ]
      return {
        ...seated,
        grip: 'tips',
        fingers,
        thumb: 1, // over the handle
        rad: (0.05 - fingertip(fingers)[0]) / 2,
        palm: () => palm,
        point: () => point,
        hand: (s) => {
          const tip = fingertip(fingers)
          return sum(wristOver(s), mul(palm, tip[0]), mul(point, tip[1]), mul(cross(point, palm), s * tip[2]))
        },
        elbow: elbowOut,
        gear: (k) => [...seatBench(), ...([-1, 1] as const).flatMap((s) => dumbbell(place(k, s, ['W', middle[0], middle[1], 0]), Z, { kg: 7, size: 0.75 }))],
      }
    },
  },
  'wrist-pronation-supination': {
    kind: 'loop',
    frame: { at: [0.42, 0.68, 0.12], size: 0.75 },
    seconds: 6,
    keys: 24,
    yaw: 60,
    pitch: 20,
    one: 1,
    main: ['Brachioradialis', 'Flexor carpi radialis', 'Extensor carpi radialis'],
    help: [],
    touch: { ...standing, 'forearm R': 'thigh R', hips: 'bench', 'hand R': 'dumbbell', 'hand L': 'thigh L' },
    pose(t) {
      const a = 78 * Math.sin(2 * Math.PI * t) // to the inside, up, to the outside, up
      const [thumb, palm]: [V, V] = [
        [0, cos(a), -sin(a)],
        [0, -sin(a), -cos(a)],
      ]
      return {
        ...seated,
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        palm: (s) => (s > 0 ? palm : [0, -1, 0]),
        point: (s) => (s > 0 ? X : [1, -0.1, 0.1]),
        axis: (s) => (s > 0 ? thumb : undefined),
        hand: (s) => (s > 0 ? sum(wristOver(s), mul(X, 0.075), mul(palm, 0.02)) : [0.36, 0.6, -0.17]),
        elbow: elbowOut,
        gear: (k) => {
          const c = k.hands[1]
          const p = (y: number) => add(c, mul(thumb, y))
          return [
            ...seatBench(),
            rod('dumbbell', p(-0.06), p(0.24), 0.0145, 'metal', { kg: 0.5 }),
            disc('dumbbell', p(0.15), thumb, 0.022, 0.009, 'metal'),
            disc('dumbbell', p(0.172), thumb, 0.062, 0.013, 'plate', { kg: 1.25, dished: true }),
            disc('dumbbell', p(0.198), thumb, 0.062, 0.013, 'plate', { kg: 1.25, dished: true }),
            disc('dumbbell', p(0.22), thumb, 0.022, 0.009, 'metal'),
          ]
        },
      }
    },
  },
  'wrist-push-up': {
    kind: 'lift',
    yaw: 30,
    pitch: 12,
    main: flexors,
    help: [],
    touch: { 'knee L': 'floor', 'knee R': 'floor', 'ball L': 'floor', 'ball R': 'floor', 'hand L': 'floor', 'hand R': 'floor' },
    pose(t) {
      const a = mix(0, 52, t)
      const [point, palm]: [V, V] = [
        [cos(a), -sin(a), 0],
        [-sin(a), -cos(a), 0],
      ]
      return {
        pel: [0, 0.485, 0],
        p: 78.4 - 8.2 * t + 1.7 * t * t, // the arms stay straight
        head: mix(80, 74, t),
        grip: 'flat',
        // the fingers stay on the floor while the palm comes up over their base
        fingers: [-a, 0, 0],
        palm: () => palm,
        point: () => point,
        hand: (s) => sum([0.6, 0.016, s * 0.19], mul(point, -0.08), mul(palm, -0.004)),
        elbow: (s) => [-1, 0, s * 0.5],
        foot: (s) => onBall(s, [-0.433, 0, s * 0.1], 70),
        knee: (s) => [0.5, -1, s * 0.05],
        gear: () => [],
      }
    },
  },
  'finger-extension': {
    kind: 'lift',
    rest: 1,
    frame: { at: [0.42, 0.88, 0.2], size: 0.5 },
    yaw: 8,
    pitch: 12,
    one: 1,
    main: ['Extensor digitorum'],
    help: [],
    touch: { ...standing, hips: 'bench', 'elbow R': 'thigh R', 'hand L': 'thigh L', 'hand R': 'rubber band' },
    pose(t) {
      return {
        ...seated,
        p: 25,
        bend: 10,
        head: 34,
        look: 22,
        grip: (s) => (s > 0 ? 'tips' : 'flat'),
        ...opened(t),
        rad: 0.012,
        palm: (s) => (s > 0 ? [-0.75, 0.4, -0.8] : [0, -1, 0]),
        point: (s) => (s > 0 ? undefined : [1, -0.1, 0.1]),
        arm: (s, k) => (s > 0 ? [sub([0.28, 0.63, 0.19], k.sh(1)), [0.5, 0.86, 0.05]] : [sub([0.1, 0.7, -0.3], k.sh(-1)), [1, -0.45, 0.5]]),
        gear: (k) => [...seatBench(), rubberBand(k, t)],
      }
    },
  },

  bouldering: {
    kind: 'path',
    seconds: 26,
    keys: 60,
    yaw: -52,
    pitch: 6,
    main: ['forearms'],
    help: ['lats', 'Trapezius, lower part', 'Trapezius, middle part', 'Rhomboids'],
    held: 'the climbing wall',
    touch: { 'hand L': holding('hand L'), 'hand R': holding('hand R'), 'toes L': holding('foot L'), 'toes R': holding('foot R') },
    pose(t) {
      // Before a limb leaves its hold the hips go over the other foot; the legs push the body up to a reach.
      const [u, z, turn] = [
        [0.97, 1.02, 1.17, 1.21, 1.33, 1.42, 1.565, 1.57],
        [-0.07, -0.02, 0.1, 0.05, -0.08, -0.03, 0.05, 0.02],
        [4, -2, -16, 0, 15, 0, -15, 0],
      ].map((values) => table(values, t))
      const hands = (s: Side) => limbAt(s > 0 ? 'hand R' : 'hand L', t)
      const feet = (s: Side) => limbAt(s > 0 ? 'foot R' : 'foot L', t)
      return {
        pel: onWall(u, z, 0.392),
        p: -3,
        turn,
        head: -26,
        look: 0,
        drop: 0.012,
        grip: 'tips',
        fingers: (s) => [mix(14, 24, hands(s).way), mix(76, 40, hands(s).way), mix(2, 16, hands(s).way)],
        thumb: 0.2,
        palm: () => mul(offWall, -1),
        hand: (s) => {
          const { u, z, way } = hands(s)
          return onWall(u, z, 0.036 + 0.07 * way)
        },
        // the hand stays along the wall, leaning a little to its shoulder
        point: (s, k) => add(upWall, [0, 0, 0.6 * (hands(s).z - k.sh(s)[2])]),
        elbow: (s) => [-0.6, -1, s * 0.7],
        foot: (s) => {
          const { u, z, way } = feet(s)
          return onBall(s, onWall(u, z, 0.066 + 0.09 * way), 6, { out: 30, up: upWall })
        },
        knee: (s) => [0.55, 0.6, s * 0.9],
        gear: () => climbingWall(),
      }
    },
  },
}
