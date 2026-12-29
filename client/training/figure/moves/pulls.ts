import { anchor, band, bench, box, cableBar, cableStation, disc, dumbbell, line, pullUpBar, rod, step, tilted, weightStack } from '../gear.ts'
import { girth, shoeOf, solve } from '../skeleton.ts'
import { plant } from '../stance.ts'
import { type Foot, type Gear, type Move, type Pose, type Side, type Skeleton, sides } from '../types.ts'
import { type V, X, Y, Z, add, at, clamp, cos, cross, front, len, mix, mul, sin, smooth, sub, sum } from '../vec.ts'

// What a pull from above works: the back's side and the blades' lower fixers, with the elbow's benders helping.
const back = ['lats', 'Trapezius, lower part', 'Rhomboids']
const benders = ['Biceps, long head', 'Biceps, short head', 'Brachialis']

// ---------- pull-ups ----------

const barUp = 2.25
const bar: V = [0, barUp, 0]
const onBar = { 'hand L': 'pull-up bar', 'hand R': 'pull-up bar' } as const

/** The hips' height with long arms, the hands so far from the middle. */
const hanging = (wide: number) => barUp - 0.556 - Math.sqrt(0.378 - (wide - 0.165) ** 2)
const chinOver = barUp - 0.518

/** 0…1 at one speed, but for a soft start and end. */
export const evenly = (x: number) => {
  const t = clamp(x)
  const soft = 0.12
  const way = (u: number) => (u < soft ? (u * u) / (2 * soft) : u - soft / 2)
  return (t < 0.5 ? way(t) : 1 - soft - way(1 - t)) / (1 - soft)
}
/** A foot by its ball: the sole tipped toes down by so many degrees, the toes bent up by `curl`. */
export function footAt(ball: V, tipped: number, curl = 0): Foot {
  const shoe = shoeOf([cos(tipped), -sin(tipped), 0], [-sin(tipped), -cos(tipped), 0], curl)
  return { ankle: sub(ball, shoe.ball), ...shoe }
}
/** A foot lying on its back, the toes pointing away behind: `on` is the point of the floor under the ankle. */
const toesBack = (on: V): Foot => ({ ankle: add(on, [0, 0.052, 0]), ...shoeOf([-cos(32), -sin(32), 0], [-sin(32), cos(32), 0]) })
/** A leg that hangs long from the hips, its foot `ahead` of them, the toes hanging down. */
export function longLeg(pel: V, s: Side, ahead: number, apart = 0.07): Foot {
  return { ankle: sum(pel, [ahead, -Math.sqrt(0.85 ** 2 - ahead * ahead), s * apart]), ...shoeOf([cos(48), -sin(48), 0], [-sin(48), -cos(48), 0]) }
}

/**
 * Hanging from the bar with long arms (`up` 0) to the chin over it (1): the blades go down and together first, then the
 * elbows down; the chest comes up to the bar, so the trunk leans back a little.
 */
function climb(
  up: number,
  wide: number,
  { ahead = 0.02, top = chinOver } = {},
): Pick<Pose, 'pel' | 'p' | 'head' | 'blade' | 'drop' | 'foot' | 'knee' | 'hand' | 'axis'> {
  const early = smooth(up / 0.8)
  const over = smooth((up - 0.8) / 0.2)
  const p = mix(0, -19, early) + 3 * over
  const pel: V = [mix(0, 0.045, early), mix(hanging(wide), top, up), 0]
  return {
    pel,
    p,
    head: mix(0, -7, smooth(up / 0.7)) - 3 * over,
    blade: mix(0, -17, smooth(up)),
    drop: mix(-0.004, 0.014, smooth(up / 0.5)),
    axis: () => Z,
    hand: (s) => [0, barUp, s * wide],
    foot: (s) => longLeg(pel, s, mix(ahead, 0.18, early)),
    knee: () => X,
  }
}

/**
 * A band's upper end, looped round the bar and through itself: from `upper` both strands go up behind the bar, over it
 * and down in front, where they join across the strands that hang through the loop. `z` is its place on the bar.
 */
function hitch(upper: (s: Side) => V, z: number): Gear[] {
  const loose = 0.045
  const round = (a: number): V => [0.0205 * cos(a), 0.0205 * sin(a), 0]
  const [ahead, down] = [0.0185, -0.047]
  return [
    ...sides.map((s) => {
      const on = (v: V) => sum(bar, v, [0, 0, z + s * 0.019])
      return band([upper(s), ...[215, 180, 145, 110, 75, 40, 5].map((a) => on(round(a))), on([ahead, down, 0])], 2 * loose, {
        across: Z,
        w: 0.016,
        joins: ['pull-up bar'],
      })
    }),
    band(
      [-1, 1].map((s) => sum(bar, [ahead, down, z + s * 0.036])),
      loose,
      { across: Y, w: 0.015, joins: ['pull-up bar'] },
    ),
  ]
}
/** Palms away from the face, hands a little wider than the shoulders. */
const overhand: Pick<Pose, 'palm' | 'elbow'> = { palm: () => X, elbow: (s) => [-0.1, -1, s * 0.75] }

/**
 * How far the belt lies from the hips' middle, from straight ahead round to the back in steps of 15 degrees: just over the
 * muscles where they reach out furthest in the movement, and straight across the hollow between the buttocks.
 */
const beltRound = [0.118, 0.126, 0.128, 0.132, 0.143, 0.16, 0.163, 0.16, 0.154, 0.147, 0.133, 0.121, 0.117]
/** The belt round the hips, with a chain down to a plate in front of the thighs. */
function beltWithPlate(k: Skeleton): Gear[] {
  const height = 0.075
  const [deep, wide, middle] = girth(height)
  const ring = Array.from({ length: 25 }, (_, i) => {
    const a = i * 15
    const r = beltRound[i > 12 ? 24 - i : i]
    return k.B(middle + r * cos(a), height - 0.02 * cos(a), r * sin(a))
  })
  const from = (s: Side) => k.B(middle + (deep + 0.04) * cos(28), height - 0.02, s * (wide + 0.02) * sin(28))
  const hole = add(at(from(1), from(-1), 0.5), [0.02, -0.33, 0])
  return [
    line('belt', ring, 0.014, 'pad', { soft: true, joins: ['chain'] }),
    ...sides.map((s) =>
      line('chain', [from(s), add(hole, [0, 0.13, s * 0.03]), add(hole, [0, 0.005, s * 0.024]), hole], 0.0045, 'metal', { joins: ['plate', 'belt'] }),
    ),
    disc('plate', hole, Z, 0.13, 0.016, 'plate', { dished: true, kg: 10 }),
  ]
}

// ---------- the lat pulldown's machine ----------

const boom = { c: [0.17, 2.02, 0] as V, r: 0.055 }
const tower = { c: [0.86, 2.02, 0] as V, r: 0.055 }
/** The cable from the bar's eye up over the boom's wheel: where it meets the wheel, in degrees, and how much of it is out. */
function overBoom(eye: V) {
  const v = sub(eye, boom.c)
  const l = len(v)
  const meets = ((Math.atan2(v[1], v[0]) - Math.acos(boom.r / l)) * 180) / Math.PI + 360
  return { meets, out: Math.sqrt(l * l - boom.r ** 2) + (boom.r * (meets - 90) * Math.PI) / 180 }
}
function pulldownMachine(eye: V, start: V): Gear[] {
  const run = overBoom(eye)
  const stack = weightStack([tower.c[0] + tower.r, 0, 0], 0.012 + run.out - overBoom(start).out, { height: 1.93, part: 'frame' })
  const on = (w: { c: V; r: number }, a: number): V => add(w.c, [w.r * cos(a), w.r * sin(a), 0])
  const round = (w: { c: V; r: number }, from: number, to: number) => Array.from({ length: 9 }, (_, i) => on(w, mix(from, to, i / 8)))
  return [
    ...stack.gear,
    ...sides.flatMap((s) => [
      rod('frame', [0.86, 0.03, s * 0.17], [0.86, 2.1, s * 0.17], 0.02),
      box('frame', [0.5, 2.1, s * 0.03], [0.39, 0.022, 0.007], 'metal', tilted(0), { joins: ['pulley', 'cable'] }),
    ]),
    box('frame', [0.86, 2.1, 0], [0.03, 0.022, 0.19], 'metal', tilted(0), { joins: ['cable'] }),
    ...[boom, tower].flatMap(({ c, r }) => [
      disc('pulley', c, Z, r - 0.003, 0.01, 'plate', { joins: ['cable'] }),
      rod('frame', add(c, [0, 0, -0.03]), add(c, [0, 0, 0.03]), 0.008, 'metal', { joins: ['pulley'] }),
      ...sides.map((s) => box('frame', add(c, [0, 0.04, s * 0.026]), [0.012, 0.055, 0.003], 'metal', tilted(0), { joins: ['pulley'] })),
    ]),
    line('cable', [eye, ...round(boom, run.meets, 90), ...round(tower, 90, 0), stack.top], 0.0042, 'cable', {
      taut: true,
      joins: ['pulley', 'handle', 'stack', 'frame'],
    }),
    // the seat, and the roller that keeps the thighs down
    box('seat', [-0.03, 0.44, 0], [0.17, 0.03, 0.17], 'pad', tilted(0), { r: 0.012, joins: ['frame'] }),
    box('frame', [-0.03, 0.23, 0], [0.025, 0.19, 0.025]),
    rod('thigh pad', [0.27, 0.683, -0.24], [0.27, 0.683, 0.24], 0.052, 'pad', { soft: true, joins: ['frame'] }),
    rod('frame', [0.27, 0.683, 0], [0.5, 0.683, 0], 0.016),
    box('frame', [0.5, 0.36, 0], [0.022, 0.35, 0.022]),
    box('frame', [0.38, 0.02, 0], [0.5, 0.02, 0.03]),
    box('frame', [-0.1, 0.02, 0], [0.03, 0.02, 0.2]),
    box('frame', [0.88, 0.02, 0], [0.1, 0.02, 0.22]),
  ]
}

/** Leaning ahead a little, the arms going round the shoulders almost straight, from over the head's height to the thighs. */
function armsDown(t: number): Omit<Pose, 'gear'> {
  const p = 20
  const a = mix(118, 2.6, t)
  const along: V = [sin(a), -cos(a), 0]
  return {
    pel: [-0.09, 0.915, 0],
    p,
    head: 12,
    blade: mix(4, -10, smooth(t)),
    drop: 0.012 * smooth(t),
    palm: () => cross(along, Z),
    axis: () => Z,
    hand: (s, k) => {
      const [x, y] = add(k.sh(s), mul(along, 0.619))
      return [x, y, s * 0.19]
    },
    elbow: (s) => [mix(0, -1, t), mix(-1, 0, t), s * 0.6],
    foot: (s) => plant(s, [0, 0, s * 0.12], { out: 8 }),
    knee: (s) => [1, 0.1, s * 0.1],
  }
}

const feetFlat = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' } as const

export const pulls: Record<string, Move> = {
  'lat-pulldown': {
    kind: 'lift',
    yaw: -38,
    pitch: 10,
    main: back,
    help: benders,
    held: 'the bar and the thigh pad',
    touch: { ...feetFlat, hips: 'seat', 'thigh L': 'thigh pad', 'thigh R': 'thigh pad', 'hand L': 'handle', 'hand R': 'handle' },
    pose(t) {
      const grip = (t: number): V => [mix(0.12, 0.03, t) + 0.075 * sin(180 * t), mix(1.707, 1.07, t), 0]
      const hold = (t: number) => cableBar(grip(t), Z, boom.c, 0.55)
      const p = mix(-3, -13, smooth(t))
      return {
        pel: [0, 0.59, 0],
        p,
        head: p * 0.5,
        blade: mix(0, -17, smooth(t)),
        drop: mix(0, 0.014, smooth(t / 0.5)),
        palm: () => X,
        axis: () => Z,
        hand: (s) => add(grip(t), [0, 0, s * 0.36]),
        elbow: (s) => [-0.15, -1, s * 0.6],
        foot: (s) => plant(s, [0.4, 0, s * 0.17], { out: 8 }),
        knee: (s) => [1, 1, s * 0.15],
        gear: () => [...hold(t).gear, ...pulldownMachine(hold(t).eye, hold(0).eye)],
      }
    },
  },

  'pull-up': {
    kind: 'lift',
    yaw: -38,
    held: 'the bar',
    main: back,
    help: benders,
    touch: onBar,
    pose: (t) => ({ ...climb(t, 0.33), ...overhand, gear: () => pullUpBar(bar) }),
  },

  'chin-up': {
    kind: 'lift',
    yaw: -52,
    held: 'the bar',
    main: [...back, ...benders],
    help: [],
    touch: onBar,
    pose: (t) => ({
      ...climb(t, 0.19),
      palm: () => [-1, 0, 0],
      elbow: (s) => [1, -1, s * 0.26],
      gear: () => pullUpBar(bar),
    }),
  },

  'negative-pull-up': {
    kind: 'loop',
    seconds: 8,
    keys: 72,
    yaw: -38,
    main: back,
    help: benders,
    held: 'the bar',
    touch: { ...onBar, 'ball R': [['box', 0.76, 0.85]], 'ball L': [['box', 0.8, 0.85]] },
    pose(t) {
      // slowly and evenly down from over the bar, then a foot after the other up on the box, and a small jump up again
      const push = smooth((t - 0.77) / 0.16)
      const body = climb(1 - evenly(t / 0.62) + push, 0.33)
      const top = 0.58
      return {
        ...body,
        ...overhand,
        foot: (s) => {
          const wait = s > 0 ? 0 : 0.04
          const on = clamp((t - 0.6 - wait) / 0.15) - clamp((t - 0.85) / 0.09)
          // the ball of the foot goes up in front of the box first, then over its edge
          const free = sum(body.pel, [0.115, -0.955, s * 0.07])
          const ball: V = [
            mix(free[0], 0.31, smooth((on - 0.4) / 0.6)),
            mix(free[1], top + 0.013, smooth(on / 0.75)) + 0.1 * sin(180 * smooth(on)),
            s * mix(0.07, 0.095, on),
          ]
          const heel = mix(4, 36, push)
          return footAt(ball, mix(25, heel, smooth((on - 0.55) / 0.45)), heel * smooth(on))
        },
        knee: (s) => [1, 0, s * 0.12],
        gear: () => [...pullUpBar(bar, 0.88), ...step([0.43, 0, 0], top, [0.19, 0.26], 'box')],
      }
    },
  },

  'band-assisted-pull-up': {
    kind: 'lift',
    yaw: -45,
    held: 'the bar',
    main: back,
    help: benders,
    touch: { ...onBar, 'ball R': 'band' },
    pose(t) {
      const high = climb(t, 0.33)
      // the band pulls the foot ahead under it, so the hips stay behind the bar; it passes the face on its right
      const back: V = [mix(-0.035, -0.06, t), 0, 0]
      const body = { ...high, pel: add(high.pel, back) }
      const beside = 0.11
      const ahead = mix(0.38, 0.48, smooth(t / 0.8))
      // the foot in the band is square to the shin, so the band sits under its arch
      const tipped = mix(-21, -29, t)
      const ankle = sum(body.pel, [ahead, -Math.sqrt(0.855 ** 2 - ahead * ahead), 0.1])
      const free = longLeg(body.pel, -1, mix(0.02, 0.18, smooth(t / 0.8)))
      const [toes, sole]: [V, V] = [
        [cos(tipped), -sin(tipped), 0],
        [-sin(tipped), -cos(tipped), 0],
      ]
      return {
        ...body,
        ...overhand,
        foot: (s) => (s > 0 ? { ankle, ...shoeOf(toes, sole) } : free),
        gear: () => {
          const under = (z: number, y: number) => sum(ankle, mul(toes, 0.07), mul(sole, y), [0, 0, z])
          const strand = (z: number, y: number): V[] => [under(z * 0.8, 0.073), under(z, y)]
          const upper = (s: Side) => add(bar, [-0.006, -0.026, beside + s * 0.019])
          return [
            ...pullUpBar(bar, 0.8),
            band([upper(-1), under(-0.05, 0.02), ...strand(-0.05, 0.06).reverse(), ...strand(0.05, 0.06), under(0.05, 0.02), upper(1)], 1.9, {
              across: X,
              w: 0.016,
              joins: ['pull-up bar'],
            }),
            ...hitch(upper, beside),
          ]
        },
      }
    },
  },

  'neutral-grip-pull-up': {
    kind: 'lift',
    yaw: -40,
    held: 'the bar',
    main: back,
    help: benders,
    touch: onBar,
    pose: (t) => ({
      ...climb(t, 0.25),
      palm: (s) => [0, 0, -s],
      axis: () => X,
      elbow: (s) => [0.25, -1, s * 0.3],
      gear: () => [...pullUpBar([0.24, barUp, 0], 0.6), ...sides.map((s) => rod('pull-up bar', [-0.13, barUp, s * 0.25], [0.24, barUp, s * 0.25], 0.0165))],
    }),
  },

  'weighted-pull-up': {
    kind: 'lift',
    yaw: -20,
    held: 'the bar',
    main: back,
    help: benders,
    touch: { ...onBar, hips: 'belt' },
    pose: (t) => {
      return {
        ...climb(t, 0.33),
        ...overhand,
        // the knees bent back and a little apart, so the plate hangs free in front of the thighs
        foot: undefined,
        knee: undefined,
        leg: (s) => [
          [mix(-0.22, -0.06, smooth(t / 0.8)), -1, s * 0.12],
          [mix(-1.2, -1.1, t), -1, 0],
        ],
        flex: 35,
        gear: (k) => [...pullUpBar(bar, 0.95), ...beltWithPlate(k)],
      }
    },
  },

  'archer-pull-up': {
    kind: 'lift',
    yaw: -62,
    held: 'the bar',
    main: back,
    help: benders,
    one: 1,
    touch: onBar,
    pose(t) {
      // no wider than this: the long arm has to let the body go all the way over to the bent one
      const wide = 0.5
      const early = smooth(t / 0.8)
      // the body goes round the left hand on its long arm, over to the right one
      const over = Math.sqrt(0.38 - mix(0.507, 0.08, t) ** 2) - 0.352
      const pel: V = [mix(0, 0.045, early), mix(hanging(wide) + 0.01, chinOver, t), over]
      return {
        ...climb(t, wide),
        pel,
        ...overhand,
        foot: (s) => longLeg(pel, s, mix(0.02, 0.18, early)),
        gear: () => pullUpBar(bar, 0.85),
      }
    },
  },

  'scapular-pull-up': {
    kind: 'lift',
    rest: 0.9,
    yaw: -62,
    held: 'the bar',
    main: ['lats', 'Trapezius, lower part'],
    help: [],
    touch: onBar,
    pose(t) {
      const sunk = -0.035
      const drop = mix(sunk, 0.03, t)
      const pel: V = [0, hanging(0.3) + drop + mix(0.001, 0.009, t * t), 0]
      return {
        ...climb(0, 0.3),
        ...overhand,
        // the arms stay long: the body rises by what the shoulder blades go down
        pel,
        p: mix(0, -5, t),
        drop,
        blade: mix(4, -8, t),
        foot: (s) => longLeg(pel, s, mix(0.02, 0.05, t)),
        gear: () => pullUpBar(bar),
      }
    },
  },

  'lock-off-hold': {
    kind: 'hold',
    yaw: -52,
    held: 'the bar',
    main: [...back, ...benders],
    help: [],
    touch: onBar,
    pose: (t) => ({ ...climb(1, 0.3), ...overhand, breath: t, gear: () => pullUpBar(bar) }),
  },

  'straight-arm-pulldown': {
    kind: 'lift',
    yaw: -36,
    main: ['lats'],
    help: [],
    held: 'the cable',
    touch: { ...feetFlat, 'hand L': 'handle', 'hand R': 'handle' },
    pose(t) {
      const from: V = [0.95, 1.92, 0]
      const start = armsDown(0)
      const hold = (hands: [V, V]) => cableBar(at(hands[0], hands[1], 0.5), Z, from, 0.28)
      const first = hold(solve({ ...start, gear: () => [] }).hands).eye
      return {
        ...armsDown(t),
        gear: (k) => {
          const { gear, eye } = hold(k.hands)
          return [...gear, ...cableStation(from, eye, first, { height: 2.1 })]
        },
      }
    },
  },

  'band-lat-pulldown': {
    kind: 'lift',
    yaw: -38,
    pitch: 10,
    main: back,
    help: benders,
    touch: { 'knee L': 'floor', 'knee R': 'floor', 'toes L': 'floor', 'toes R': 'floor', 'hand L': 'band', 'hand R': 'band' },
    pose(t) {
      const ring: V = [0.27, 2.03, 0]
      return {
        pel: [-0.02, 0.488, 0],
        p: mix(0, -2, t),
        head: 0,
        blade: mix(0, -17, smooth(t)),
        drop: mix(0, 0.014, smooth(t / 0.5)),
        rad: 0.005,
        palm: () => X,
        axis: () => Z,
        hand: (s) => [mix(0.09, 0.11, t) + 0.05 * sin(180 * t), mix(1.644, 1.0, t), s * mix(0.23, 0.28, t)],
        elbow: (s) => [-0.1, -1, s * 0.45],
        foot: (s) => toesBack([-0.45, 0, s * 0.1]),
        knee: () => X,
        gear: (k) => {
          const end = (s: Side): V[] => {
            const h = k.hands[s < 0 ? 0 : 1]
            return [add(h, [0, 0, s * 0.055]), h, add(h, [0, 0.004, s * -0.042])]
          }
          return [band([...end(-1), ring, ...end(1).reverse()], 0.75, { across: X, w: 0.016 }), ...anchor(ring)]
        },
      }
    },
  },

  'dumbbell-pullover': {
    kind: 'rep',
    yaw: 24,
    pitch: 16,
    main: ['lats', 'chest'],
    help: [],
    touch: { ...feetFlat, hips: 'bench', 'upper back': 'bench', head: 'bench', 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      const top = 0.44
      const size = 1.3
      const a = mix(3, -86, t) // the arms, from upright back beside the head
      const along: V = [sin(a), cos(a), 0]
      // the dumbbell hangs from the hands, tipped a little along the arms
      const tip = mix(0, -28, t)
      const up: V = [sin(tip), cos(tip), 0]
      const away: V = [-cos(tip), sin(tip), 0]
      return {
        pel: [0, top + 0.148, 0],
        p: -93,
        head: -91,
        nod: -0.003,
        grip: 'flat',
        // both palms flat under the upper head, the handle between the thumbs
        palm: () => up,
        point: (s) => add(mul(away, 0.95), [0, 0, -s * 0.3]),
        hand: (s, k) => {
          const [x, y] = add(k.sh(s), mul(along, 0.522))
          return [x, y, s * 0.075]
        },
        elbow: (s, k) => add(k.R([0, 0, s]), mul(front(a), 0.6)),
        foot: (s) => plant(s, [0.52, 0, s * 0.2], { out: 10 }),
        knee: (s) => [0.4, 1, s * 0.15],
        gear: (k) => {
          const inner = add(at(k.hands[0], k.hands[1], 0.5), mul(up, 0.0245)) // the upper head's inner side, on the palms
          return [...bench([-0.27, 0, 0], { top, length: 1.12 }), ...dumbbell(sum(inner, mul(away, 0.07), mul(up, -0.067)), up, { size, kg: 14 })]
        },
      }
    },
  },

  'sliding-floor-pulldown': {
    kind: 'lift',
    yaw: -50,
    pitch: 34,
    main: back,
    help: benders,
    touch: { 'hand L': 'floor', 'hand R': 'floor', belly: 'towel', 'toes L': 'floor', 'toes R': 'floor' },
    pose(t) {
      // the hands stay where they press into the floor, and the body slides ahead to them
      const pel: V = [mix(-0.56, 0.04, t), 0.1165, 0]
      return {
        pel,
        p: 87.5,
        head: 80,
        blade: mix(0, -14, smooth(t)),
        drop: mix(0, 0.014, smooth(t / 0.5)),
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: (s) => [1, 0, -s * 0.05],
        hand: (s) => [0.5, 0.022, s * 0.29],
        // out to the sides on the way, then back beside the ribs
        elbow: (s) => [mix(-0.2, -1, smooth(t)), 0.1 + 0.4 * sin(180 * t * t), s * mix(1, 0.3, smooth(t))],
        foot: (s) => toesBack([pel[0] - 0.8565, 0, s * 0.09]),
        knee: () => [0, -1, 0],
        gear: () => [box('towel', [pel[0] + 0.2, 0.003, 0], [0.34, 0.003, 0.2], 'color', tilted(0), { soft: true, r: 0.002 })],
      }
    },
  },
}
