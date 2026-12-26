import { shoeOf } from '../skeleton.ts'
import { band, barbell, bench, dumbbell, step } from '../gear.ts'
import { hang, plant } from '../stance.ts'
import type { Foot, Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { type V, X, Z, add, clamp, cos, mix, mul, norm, sin, smooth, sub, table } from '../vec.ts'

/** The hands on the hips, elbows out: they show the legs and keep the trunk tall. */
const handsOnHips: Pick<Pose, 'grip' | 'palm' | 'point' | 'hand' | 'elbow'> = {
  grip: 'flat',
  palm: (s, k) => k.R([0, -0.2, -s]),
  point: (s, k) => k.R([0.9, -0.5, -s * 0.12]),
  hand: (s, k) => k.B(-0.055, 0.135, s * 0.163),
  elbow: (s) => [-0.75, 0, s],
}
/** A dumbbell in each hand, hanging straight down beside the legs. */
const dumbbellsHanging: Pick<Pose, 'palm' | 'axis' | 'hand' | 'elbow'> = {
  palm: (s) => [0, 0, -s],
  axis: () => X,
  hand: (s, k) => hang(k, s, k.sh(s)[0] + 0.02, s * 0.285, 0.6205),
  elbow: (s) => [-1, 0, s * 0.35],
}
const dumbbells = (k: Skeleton): Gear[] => k.hands.flatMap((c) => dumbbell(c, X))

/** How far a foot is on its way from one place to another: it lifts off, travels and comes down between t = from and to. */
function swing(t: number, from: number, to: number, height: number) {
  const u = clamp((t - from) / (to - from))
  return { way: smooth(u), up: 16 * u * u * (1 - u) * (1 - u) * height }
}
/** A foot lying on its instep, the ankle at c and the foot pointing back and down by so many degrees, its toes flat again. */
const instepBack = (c: V, down: number): Foot => ({ ankle: c, ...shoeOf([-cos(down), -sin(down), 0], [-sin(down), cos(down), 0], -20) })

/** In a long stride, the right foot flat ahead and the left heel up; straight down until the back knee is just above the floor. */
const longStance = (t: number): Pick<Pose, 'pel' | 'p' | 'head' | 'foot' | 'knee'> => ({
  pel: [mix(-0.03, 0, t), mix(0.8, 0.505, t), 0],
  p: mix(2, 5, t),
  head: 2,
  foot: (s) => (s > 0 ? plant(s, [0.34, 0, 0.1], { out: 4 }) : plant(s, [-0.635, 0, -0.1], { heel: mix(42, 62, t) })),
  knee: (s) => (s > 0 ? [1, 0.3, 0.05] : [1, -0.4, -0.05]),
})

/** The heel on the ground and the toes up by so many degrees: `on` is the point under the ankle once the foot is flat. */
function heelDown(s: Side, on: V, toesUp: number, out = 0): Foot {
  const ahead: V = [cos(toesUp) * cos(out), sin(toesUp), cos(toesUp) * s * sin(out)]
  const down: V = [sin(toesUp) * cos(out), -cos(toesUp), sin(toesUp) * s * sin(out)]
  const flat = plant(s, on, { out })
  if (!('heel' in flat)) return flat
  const shoe = shoeOf(ahead, down)
  return { ankle: sub(add(flat.ankle, flat.heel), shoe.heel), ...shoe }
}

/**
 * A lunge with a long step ahead of the right foot: it lifts off at t = 0.1, its heel lands at 0.5, then the back knee sinks
 * to just above the floor; and pushed back the same way.
 */
const stride = { off: 0.1, land: 0.5, long: 0.9 }
function forward(t: number, lean: number[]): Pick<Pose, 'pel' | 'p' | 'head' | 'foot' | 'knee'> {
  const { way, up } = swing(t, stride.off, stride.land, 0.09)
  const p = table(lean, t)
  return {
    pel: [
      table([0, 0.015, 0.18, 0.45, 0.52, 0.55, 0.56], t),
      table([0.92, 0.905, 0.85, 0.75, 0.66, 0.575, 0.505], t),
      table([0, -0.05, -0.045, -0.02, 0, 0.01, 0.01], t),
    ],
    p,
    head: 2,
    foot: (s) =>
      s > 0
        ? heelDown(s, [stride.long * way, up, mix(0.09, 0.1, way)], table([0, 0, 4, 16, 0, 0, 0], t), 4)
        : plant(s, [0, 0, -0.09], { heel: table([0, 0, 8, 34, 50, 58, 62], t) }),
    knee: (s) => (s > 0 ? [1, 0.3, 0.05] : [1, -0.4, -0.05]),
  }
}
const forwardTouch: Move['touch'] = {
  'ball L': 'floor',
  'heel L': [['floor', 0, 0.08]],
  'heel R': [
    ['floor', 0, stride.off],
    ['floor', stride.land, 1],
  ],
  'ball R': [
    ['floor', 0, stride.off],
    ['floor', 0.67, 1],
  ],
}

/**
 * Walking in lunges on the spot: the floor goes back by one step `long` in every half round. In a foot's own two steps,
 * `round` = 0…2, it stands ahead at 0 and the body passes over it; then it is the back foot, whose heel comes up; it leaves
 * the floor at 1 + off, swings past and lands on its heel at 1 + land.
 */
const walk = { long: 0.88, off: 0.26, land: 0.77, ahead: 0.34 }
function walkingFoot(s: Side, round: number): Foot {
  const { way, up } = swing(round, 1 + walk.off, 1 + walk.land, 0.09)
  const on: V = [walk.ahead - walk.long * round + 2 * walk.long * way, up, s * 0.1]
  const heel =
    round < 1 + walk.off
      ? 62 * smooth((round - 0.44) / 0.52) + 6 * smooth((round - 1) / walk.off)
      : 68 - 84 * smooth((round - 1 - walk.off) / (walk.land - walk.off)) + 16 * smooth((round - 1 - walk.land) / 0.17)
  return heel >= 0 ? plant(s, on, { heel, out: 4 }) : heelDown(s, on, -heel, 4)
}

export const lunges: Record<string, Move> = {
  'bulgarian-split-squat': {
    kind: 'rep',
    yaw: 44,
    main: ['quads', 'glutes'],
    help: [],
    one: 1,
    touch: { 'ball R': 'floor', 'heel R': 'floor', 'ball L': 'bench', 'toes L': 'bench' },
    pose(t) {
      const p = mix(7, 16, t)
      return {
        ...dumbbellsHanging,
        pel: [mix(0.09, 0, t), mix(0.905, 0.54, t), 0.018], // (the weight mostly on the front foot)
        p,
        head: p * 0.4,
        foot: (s) => (s > 0 ? plant(s, [0.28, 0, 0.1], { out: 5 }) : instepBack([-0.51, 0.474, -0.1], mix(33.5, 32, t))),
        knee: (s) => (s > 0 ? [1, 0.3, 0.1] : [0.5, -1, 0]),
        gear: (k) => [...bench([-0.69, 0, 0], { across: true }), ...dumbbells(k)],
      }
    },
  },
  'split-squat': {
    kind: 'rep',
    yaw: 30,
    main: ['quads', 'glutes'],
    help: [],
    one: 1,
    touch: { 'ball R': 'floor', 'heel R': 'floor', 'ball L': 'floor', 'hand L': 'hips', 'hand R': 'hips' },
    pose: (t) => ({ ...handsOnHips, ...longStance(t), gear: () => [] }),
  },
  'reverse-lunge': {
    kind: 'rep',
    seconds: 5,
    yaw: 30,
    main: ['quads', 'glutes'],
    help: [],
    one: 1,
    steps: [[0.09, 0.55]],
    touch: {
      'ball R': 'floor',
      'heel R': 'floor',
      'ball L': [
        ['floor', 0, 0.08],
        ['floor', 0.55, 1],
      ],
      'hand L': 'hips',
      'hand R': 'hips',
    },
    pose(t) {
      const { way, up } = swing(t, 0.09, 0.55, 0.075)
      return {
        ...handsOnHips,
        // the weight goes over the standing foot before the other one leaves the floor
        pel: [
          table([0, -0.01, -0.08, -0.24, -0.285, -0.297, -0.3], t),
          table([0.92, 0.905, 0.86, 0.755, 0.665, 0.58, 0.505], t),
          table([0, 0.05, 0.05, 0.035, 0.02, 0.015, 0.015], t),
        ],
        p: table([1, 3, 6, 9, 8, 6, 5], t),
        head: 3,
        foot: (s) => (s > 0 ? plant(s, [0, 0, 0.085], { out: 4 }) : plant(s, [mix(0, -0.87, way), up, -0.1], { heel: table([0, 18, 32, 44, 52, 57, 62], t) })),
        knee: (s) => (s > 0 ? [1, 0.3, 0.05] : [1, -0.4, -0.05]),
        gear: () => [],
      }
    },
  },
  'forward-lunge': {
    kind: 'rep',
    seconds: 5,
    yaw: 30,
    main: ['quads', 'glutes'],
    help: [],
    one: 1,
    steps: [[stride.off, stride.land]],
    touch: { ...forwardTouch, 'hand L': 'hips', 'hand R': 'hips' },
    pose: (t) => ({ ...handsOnHips, ...forward(t, [1, 1, 1, 2, 4, 5, 5]), gear: () => [] }),
  },
  'dumbbell-lunge': {
    kind: 'rep',
    seconds: 5,
    yaw: 42,
    main: ['quads', 'glutes'],
    help: [],
    one: 1,
    steps: [[stride.off, stride.land]],
    touch: forwardTouch,
    pose: (t) => ({ ...dumbbellsHanging, ...forward(t, [2, 2, 2, 3, 5, 6, 6]), gear: dumbbells }),
  },
  'barbell-lunge': {
    kind: 'rep',
    seconds: 5,
    yaw: 34,
    main: ['quads', 'glutes'],
    help: [],
    one: 1,
    steps: [[stride.off, stride.land]],
    touch: { ...forwardTouch, 'upper back': 'barbell' },
    pose: (t) => ({
      ...forward(t, [5, 5, 5, 6, 8, 9, 9]),
      blade: -4,
      palm: () => [1, 0, 0],
      axis: () => Z,
      hand: (s, k) => k.B(-0.1325, 0.497, s * 0.37),
      elbow: (s) => [-0.55, -1, s * 0.1],
      gear: (k) => barbell(k.B(-0.1325, 0.497, 0), { kg: 40, plate: 0.17 }),
    }),
  },
  'dumbbell-walking-lunge': {
    kind: 'loop',
    seconds: 5,
    keys: 48,
    yaw: 30,
    main: ['quads', 'glutes'],
    help: [],
    steps: [
      [walk.off / 2, walk.land / 2],
      [0.5 + walk.off / 2, 0.5 + walk.land / 2],
    ],
    touch: {
      'ball R': [
        ['floor', 0, 0.5 + walk.off / 2],
        ['floor', 0.97, 1],
      ],
      'heel R': [
        ['floor', 0, 0.21],
        ['floor', 0.5 + walk.land / 2, 1],
      ],
      'ball L': [
        ['floor', 0, walk.off / 2],
        ['floor', 0.47, 1],
      ],
      'heel L': [['floor', walk.land / 2, 0.71]],
    },
    pose(t) {
      // each half of the round is one step, on the right foot first; t = 0 and 0.5 are the lowest points
      const u = (2 * t) % 1
      const standing = 2 * t < 1 || t === 1 ? 1 : -1
      const rise = Math.sin(Math.PI * u) ** 2
      const p = mix(6, 3, rise)
      return {
        ...dumbbellsHanging,
        pel: [-(walk.long * 0.35 * Math.sin(2 * Math.PI * u)) / (2 * Math.PI), mix(0.505, 0.885, rise), standing * 0.045 * Math.sin(Math.PI * u)],
        p,
        head: 2,
        foot: (s) => walkingFoot(s, (2 * t + (s > 0 ? 0 : 1)) % 2),
        knee: (s) => [1, -0.2, s * 0.05],
        gear: dumbbells,
      }
    },
  },
  'band-split-squat': {
    kind: 'rep',
    yaw: 34,
    main: ['quads', 'glutes'],
    help: [],
    one: 1,
    touch: { 'ball R': 'floor', 'heel R': 'floor', 'ball L': 'floor' },
    pose(t) {
      return {
        ...longStance(t),
        rad: 0.008,
        palm: (s) => [-0.6, 0, -s],
        axis: (s) => norm([0, 1, s * 0.25]),
        hand: (s, k) => k.B(0.1, 0.475, s * 0.27),
        elbow: (s) => [0, -1, s * 0.6],
        gear: (k) => {
          // from one hand down, under the middle of the front foot and up to the other hand
          const end = (i: 0 | 1, s: Side): V[] => {
            const a = k.hold[s].axis
            const h = k.hands[i]
            return [add(h, mul(a, 0.055)), h, add(h, mul(a, -0.05)), [0.41, 0.012, 0.1 + s * 0.06], [0.41, 0.003, 0.1 + s * 0.045]]
          }
          return [band([...end(0, -1), ...end(1, 1).reverse()], 1.7, { across: X })]
        },
      }
    },
  },
  'lateral-lunge': {
    kind: 'rep',
    seconds: 5,
    yaw: 62,
    main: ['quads', 'glutes'],
    help: [],
    one: 1,
    steps: [[0.1, 0.5]],
    touch: {
      'ball L': 'floor',
      'heel L': 'floor',
      'ball R': [
        ['floor', 0, 0.08],
        ['floor', 0.5, 1],
      ],
      'heel R': [
        ['floor', 0, 0.08],
        ['floor', 0.5, 1],
      ],
    },
    pose(t) {
      const { way, up } = swing(t, 0.1, 0.5, 0.05)
      const p = table([2, 3, 7, 16, 26, 34, 39], t)
      const arms = mix(20, 78, smooth(t))
      return {
        pel: [
          table([0, 0, -0.01, -0.06, -0.14, -0.215, -0.27], t),
          table([0.92, 0.91, 0.85, 0.77, 0.715, 0.667, 0.625], t),
          table([0, -0.045, 0.12, 0.41, 0.51, 0.575, 0.61], t),
        ],
        p,
        head: p * 0.4,
        grip: 'flat',
        palm: (s) => [0, -1, -s * 0.5],
        arm: (s) => [
          [sin(arms), -cos(arms), s * 0.05],
          [sin(arms + 6), -cos(arms + 6), -s * 0.04],
        ],
        elbow: (s) => [0, -1, s],
        foot: (s) => plant(s, [0, s > 0 ? up : 0, s > 0 ? mix(0.055, 0.86, way) : -0.055], { out: s > 0 ? 16 : 25 }),
        knee: (s) => [1, 0.3, s * 0.35],
        gear: () => [],
      }
    },
  },
  'dumbbell-step-up': {
    kind: 'lift',
    yaw: -8,
    main: ['quads', 'glutes'],
    help: [],
    one: 1,
    touch: {
      'ball R': 'box',
      'heel R': 'box',
      'ball L': [
        ['floor', 0, 0.08],
        ['box', 1, 1],
      ],
      'heel L': [
        ['floor', 0, 0.08],
        ['box', 1, 1],
      ],
    },
    steps: [[0.8, 1]], // the free foot comes down beside the other
    pose(t) {
      const top = 0.4
      const p = table([10, 28, 29, 22, 13, 5, 2], t)
      const up = table([0.905, 0.91, 1.03, 1.155, 1.255, 1.305, 1.327], t)
      const off = smooth((t - 0.08) / 0.12) // the free foot leaves the floor
      const over = table([0, 0.088, 0.092, 0.09, 0.088, 0.08, 0.0], t) // the hips over the foot on the box
      return {
        ...dumbbellsHanging,
        // wide enough for the thigh to pass
        hand: (s, k) => hang(k, s, k.sh(s)[0] + 0.02, over + s * 0.31, 0.6205),
        pel: [table([0.05, 0.135, 0.17, 0.22, 0.265, 0.29, 0.3], t), up, over],
        p,
        head: p * 0.4,
        // the free foot stays flat until the other leg lifts it: no push from the floor. Then it goes up
        // behind the box, in over its edge and down beside the other
        foot: (s) =>
          s > 0
            ? plant(s, [0.3, top, 0.1], { out: 5 })
            : plant(
                s,
                [table([0, 0, -0.03, -0.03, 0.1, 0.26, 0.3], t), (up - 0.905) * off + table([0, 0.012, 0.012, 0.09, 0.11, 0.04, -0.022], t) * off, -0.1],
                {
                  heel: table([0, 0, 22, 32, 24, 8, 0], t) * off,
                  out: 5,
                },
              ),
        knee: (s) => (s > 0 ? [1, 0.5, 0.02] : [1, 0.2, -0.08]),
        gear: (k) => [...step([0.42, 0, 0], top, [0.2, 0.28], 'box'), ...dumbbells(k)],
      }
    },
  },
}
