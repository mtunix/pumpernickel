import { band, bench, box, rod, ring, step } from '../gear.ts'
import { ankleUp, instep, onBall, plant, wristUp } from '../stance.ts'
import { shoeOf, size } from '../skeleton.ts'
import type { Foot, Gear, Move, Pose, Side } from '../types.ts'
import { type V, X, add, at, clamp, cos, front, lean, mix, mul, norm, sin, smooth, sum } from '../vec.ts'

const chestPress = { main: ['chest'], help: ['triceps', 'Deltoid, front'] }
const both: Side[] = [-1, 1]
const down: V = [0, -1, 0]

// ---------------------------------------------------------------- push-ups

const handsAndBalls: Move['touch'] = {
  'hand L': 'floor',
  'hand R': 'floor',
  'ball L': 'floor',
  'ball R': 'floor',
  'toes L': 'floor',
  'toes R': 'floor',
}
/** From the ankles to the hips with the knees as good as straight. */
const legLong = 0.8586

/**
 * The body in one line on the balls of the feet, which stay where they are (x = 0): it leans by `p` (90: level), the heels
 * are `lift` degrees up. They turn on ahead as the body goes down, so the shoulders come forward over the hands.
 */
function plank(p: number, lift: number, { apart = 0.09, up = 0 }: { apart?: number; up?: number } = {}): Pick<Pose, 'pel' | 'p' | 'head' | 'foot' | 'knee'> {
  const foot = (s: Side): Foot => onBall(s, [0, up, s * apart], lift)
  const ankle = foot(1).ankle
  const reach = Math.sqrt(legLong ** 2 - (apart - 0.088) ** 2)
  return { pel: add([ankle[0], ankle[1], 0], mul(lean(p), reach)), p, head: p - 5, foot, knee: () => mul(front(p), 1) }
}
/** Flat hands that stay on the ground, `turned` degrees out. */
const planted = (x: number, z: number, y = wristUp, turned = 0): Pick<Pose, 'grip' | 'palm' | 'hand' | 'point'> => ({
  grip: 'flat',
  palm: () => down,
  hand: (s) => [x, y, s * z],
  point: (s) => [cos(turned), 0, s * sin(turned)],
})

// ---------------------------------------------------------------- dips

const [barHeight, barsApart] = [1.08, 0.27]
/** Two level bars to stand between, their middle at x = 0. */
function dipBars(height: number, apart: number): Gear[] {
  const parts: Gear[] = [box('bars', [-0.36, 0.02, 0], [0.025, 0.02, apart])]
  for (const s of both) {
    parts.push(rod('bars', [-0.42, height, s * apart], [0.52, height, s * apart], 0.019), box('bars', [0.05, 0.02, s * apart], [0.5, 0.02, 0.025]))
    for (const x of [-0.36, 0.46]) parts.push(rod('bars', [x, 0.03, s * apart], [x, height, s * apart], 0.021))
  }
  return parts
}
/** Where the hips are when the shoulders are at (x, y) and the trunk leans by p. */
const hipsUnder = (x: number, y: number, p: number): V => sum([x, y, 0], mul(lean(p), -0.488), mul(front(p), 0.012))

/** On straight arms between two bars (or rings) at this height, and down until the upper arms are about level. */
function dip(
  t: number,
  height: number,
  apart: number,
): Pick<Pose, 'pel' | 'p' | 'head' | 'hand' | 'palm' | 'point' | 'elbow' | 'leg' | 'flex' | 'drop' | 'blade'> {
  const p = mix(12, 34, t)
  return {
    pel: hipsUnder(mix(0.05, 0.17, t), height + mix(0.63, 0.295, t), p),
    p,
    head: p * 0.55,
    blade: mix(0, -6, t),
    drop: mix(0.022, 0, t),
    hand: (s) => [0, height, s * apart],
    // the heel of the hand on top of the bar, the fingers round its outer side
    palm: (s) => [0, -0.6, -s * 0.8],
    point: (s) => [0.1, -0.8, s * 0.6],
    elbow: (s) => [-1, 0.1, s * 0.4],
    leg: (s) => [
      [mix(-0.02, 0.0, t), -1, s * 0.05],
      [-1, -0.55, 0],
    ],
    flex: 35,
  }
}

/** 0…1 while t goes from `from` to `to`: evenly, but for a soft start and end. */
function glide(t: number, from: number, to: number) {
  const x = clamp((t - from) / (to - from))
  const soft = 0.15
  const early = (x: number) => (x < soft ? (x * x) / (2 * soft) : x - soft / 2) / (1 - soft)
  return x < 0.5 ? early(x) : 1 - early(1 - x)
}

/** The step of the negative dip: high enough to stand on it with straight legs between straight arms. */
const landing = { top: 0.31, foot: 0.02 }
/**
 * The negative dip at t: slowly down on the arms alone, the feet to the step, up again by the legs, the feet off the step.
 * One foot goes a little ahead of the other. `low`: how far down the dip is; `stands`: how far each foot is on the step.
 */
const negative = {
  low: (t: number) => glide(t, 0, 0.6) - glide(t, 0.725, 0.88),
  stands: (s: Side, t: number) => (s > 0 ? smooth((t - 0.6) / 0.105) - smooth((t - 0.88) / 0.105) : smooth((t - 0.615) / 0.105) - smooth((t - 0.895) / 0.105)),
}
/** A foot between hanging behind the body, the knee bent, and standing on the step. */
function toStep(s: Side, hips: V, stands: number): Foot {
  const knee = add(hips, [0, -size.thigh, s * (size.hip + 0.015)])
  const hanging = add(knee, mul(norm([-1, -0.9, 0]), size.shin))
  const standing: V = [landing.foot, landing.top + ankleUp, s * 0.1]
  // over the step's edge in an arc, the toes coming up well before the foot gets there
  const ankle = add(at(hanging, standing, stands), [0, 0.17 * sin(180 * stands ** 0.7), 0])
  const toesDown = 66 * (1 - stands) ** 1.2
  return { ankle, ...shoeOf([cos(toesDown), -sin(toesDown), 0], [-sin(toesDown), -cos(toesDown), 0]) }
}

export const pushups: Record<string, Move> = {
  'push-up': {
    kind: 'rep',
    yaw: 52,
    pitch: 9,
    ...chestPress,
    touch: handsAndBalls,
    pose(t) {
      return {
        ...plank(mix(71.8, 89.4, t), mix(60, 84, t)),
        ...planted(1.275, 0.3),
        blade: mix(3, -12, t),
        elbow: (s) => [-1, 0.35, s * 0.9],
        gear: () => [],
      }
    },
  },
  'incline-push-up': {
    kind: 'rep',
    yaw: 48,
    pitch: 12,
    ...chestPress,
    touch: { ...handsAndBalls, 'hand L': 'bench', 'hand R': 'bench' },
    pose(t) {
      return {
        ...plank(mix(51.4, 70.8, t), mix(46, 74, t)),
        ...planted(1.17, 0.32, 0.44 + wristUp),
        blade: mix(3, -12, t),
        elbow: (s) => [-1, 0.8, s * 1.8],
        gear: () => bench([1.265, 0, 0], { across: true }),
      }
    },
  },
  'knee-push-up': {
    kind: 'rep',
    yaw: 52,
    pitch: 10,
    ...chestPress,
    touch: { 'hand L': 'floor', 'hand R': 'floor', 'knee L': 'floor', 'knee R': 'floor', 'toes L': 'floor', 'toes R': 'floor' },
    pose(t) {
      const p = mix(56.9, 84.5, t)
      return {
        // the thighs stay clear of the floor
        pel: add([0, 0.059, 0], mul(lean(mix(56.9, 80.5, t)), 0.43)),
        p,
        head: p - 5,
        ...planted(0.79, 0.3),
        blade: mix(3, -12, t),
        elbow: (s) => [-1, 0.35, s * 0.9],
        // kneeling: the shins lie on the floor behind the knees, the tops of the feet too
        foot: (s) => instep([-0.4297, 0, s * 0.088]),
        knee: () => [1, -1, 0],
        gear: () => [],
      }
    },
  },
  'decline-push-up': {
    kind: 'rep',
    yaw: 52,
    pitch: 9,
    main: ['chest'],
    help: ['Deltoid, front', 'triceps'],
    touch: { ...handsAndBalls, 'ball L': 'step', 'ball R': 'step', 'toes L': 'step', 'toes R': 'step' },
    pose(t) {
      const up = 0.38
      return {
        ...plank(mix(88.5, 104.5, t), mix(60, 96, t), { up }),
        ...planted(1.32, 0.33),
        blade: mix(3, -10, t),
        elbow: (s) => [-1, 0.6, s * 1.5],
        gear: () => step([-0.06, 0, 0], up, [0.17, 0.26]),
      }
    },
  },
  'narrow-push-up': {
    kind: 'rep',
    yaw: 40,
    pitch: 9,
    main: ['triceps'],
    help: ['chest', 'Deltoid, front'],
    touch: handsAndBalls,
    pose(t) {
      return {
        ...plank(mix(71.2, 88, t), mix(52, 88, t)),
        ...planted(1.19, 0.135),
        blade: mix(4, -8, t),
        elbow: (s) => [-1, 1.2, s * 0.7],
        gear: () => [],
      }
    },
  },
  'archer-push-up': {
    kind: 'rep',
    yaw: 70,
    pitch: 12,
    ...chestPress,
    one: 1,
    touch: handsAndBalls,
    pose(t) {
      const p = mix(77.3, 89.4, t)
      const [apart, lift] = [0.09, mix(64, 82, t)]
      // The body swings about the feet, towards the right hand, and stays level: the left foot rolls on farther than the right.
      const turn = 7.3 * t
      const foot = (s: Side): Foot => onBall(s, [0, 0, s * apart], lift - s * 4.8 * t)
      const ankle = mul(add(foot(1).ankle, foot(-1).ankle), 0.5)
      const line = mul(lean(p), legLong)
      return {
        pel: [ankle[0] + line[0] * cos(turn), ankle[1] + line[1], line[0] * sin(turn)],
        p,
        turn,
        head: p - 5,
        ...planted(1.3, 0.522, wristUp, 50),
        blade: (s) => (s > 0 ? mix(2, -8, t) : 3),
        elbow: (s) => (s > 0 ? [-1, 0.5, 0.9] : [-1, 0.2, -0.5]),
        foot,
        knee: () => front(p),
        gear: () => [],
      }
    },
  },
  'one-arm-push-up': {
    kind: 'rep',
    yaw: 48,
    pitch: 12,
    main: ['chest', 'triceps'],
    help: ['Deltoid, front', 'abs', 'obliques'],
    one: 1,
    touch: { 'hand R': 'floor', 'hand L': 'low back', 'ball L': 'floor', 'ball R': 'floor', 'toes L': 'floor', 'toes R': 'floor' },
    pose(t) {
      const p = mix(71, 87.6, t)
      return {
        ...plank(p, mix(52, 90, t), { apart: 0.3 }),
        grip: 'flat',
        hand: (s, k) => (s > 0 ? [1.165, wristUp, 0.155] : k.B(-0.125, 0.12, -0.03)),
        palm: (s, k) => (s > 0 ? down : mul(k.spine(0.1).f, -1)),
        point: (s, k) => (s > 0 ? X : add(k.spine(0.1).r, mul(k.spine(0.1).u, 0.3))),
        blade: (s) => (s > 0 ? mix(3, -8, t) : -6),
        elbow: (s, k) => (s > 0 ? [-1, 1.2, 0.8] : add(mul(k.spine(0.1).r, -1), mul(k.spine(0.1).f, -0.6))),
        gear: () => [],
      }
    },
  },
  'band-push-up': {
    kind: 'rep',
    yaw: 52,
    pitch: 14,
    ...chestPress,
    touch: { ...handsAndBalls, 'upper back': 'band' },
    pose(t) {
      return {
        ...plank(mix(71.8, 89.4, t), mix(60, 84, t)),
        ...planted(1.275, 0.3),
        blade: mix(3, -12, t),
        elbow: (s) => [-1, 0.35, s * 0.9],
        gear: (k) => {
          // From under one palm up behind the arm, through under the armpit and across the back just below the shoulder
          // blades' middle: there the back keeps its shape while the blades draw together.
          const half = (s: Side): V[] => [
            [1.32, 0.004, s * 0.3],
            [1.25, 0.006, s * 0.285],
            [1.215, 0.03, s * 0.268],
            ...[
              [-0.033, 0.168],
              [-0.066, 0.148],
              [-0.087, 0.124],
              [-0.103, 0.09],
              [-0.117, 0.046],
            ].map(([x, z]) => k.B(x, 0.36, s * z)),
          ]
          return [band([...half(-1), ...half(1).reverse()], 0.72, { across: k.spine(0.36).u, w: 0.022 })]
        },
      }
    },
  },
  dip: {
    kind: 'rep',
    yaw: 45,
    pitch: 10,
    ...chestPress,
    touch: { 'hand L': 'bars', 'hand R': 'bars' },
    pose(t) {
      return { ...dip(t, barHeight, barsApart), axis: () => X, gear: () => dipBars(barHeight, barsApart) }
    },
  },
  'negative-dip': {
    kind: 'loop',
    seconds: 8,
    keys: 48,
    yaw: 45,
    pitch: 10,
    ...chestPress,
    touch: {
      'hand L': 'bars',
      'hand R': 'bars',
      'ball R': [['step', 0.705, 0.88]],
      'heel R': [['step', 0.705, 0.88]],
      'ball L': [['step', 0.72, 0.895]],
      'heel L': [['step', 0.72, 0.895]],
    },
    pose(t) {
      const body = dip(negative.low(t), barHeight, barsApart)
      // the legs come forward to the step, so the hips give way to the back: the weight stays over the hands
      const back = 0.03 * negative.low(t) * negative.stands(1, t)
      const pel = add(body.pel, [-back, 0, 0])
      return {
        ...body,
        pel,
        leg: undefined,
        axis: () => X,
        foot: (s) => toStep(s, pel, negative.stands(s, t)),
        knee: (s) => [1, 0.2, s * 0.1],
        gear: () => [...dipBars(barHeight, barsApart), ...step([0.06, 0, 0], landing.top, [0.18, 0.19])],
      }
    },
  },
  'ring-dip': {
    kind: 'rep',
    yaw: 45,
    pitch: 10,
    ...chestPress,
    held: 'the rings on their straps',
    touch: { 'hand L': 'rings', 'hand R': 'rings' },
    pose(t) {
      const out = mix(22, 0, t)
      const height = 0.95
      const base = dip(t, height, 0.28)
      return {
        ...base,
        // the arms stay inside the rings and close to the body
        elbow: (s) => [-1, 0.1, s * 0.12],
        palm: (s) => [0.6 * sin(out), -0.8, -s * 0.6 * cos(out)],
        axis: (s) => norm([cos(out), 0, s * sin(out)]),
        point: (s) => [-0.8 * sin(out), -0.6, s * 0.8 * cos(out)],
        gear: (k) => both.flatMap((s, i) => ring(k.hands[i], k.hold[s].axis, [0, 2.5, s * 0.42])),
      }
    },
  },
  'bench-dip': {
    kind: 'rep',
    yaw: 8,
    pitch: 12,
    main: ['triceps'],
    help: ['chest', 'Deltoid, front'],
    touch: { 'hand L': 'bench', 'hand R': 'bench', 'heel L': 'floor', 'heel R': 'floor', 'ball L': 'floor', 'ball R': 'floor' },
    pose(t) {
      const p = mix(-10, 0, t)
      return {
        pel: hipsUnder(mix(0.045, 0.1, t), mix(1.026, 0.82, t), p),
        p,
        head: p * 0.5,
        blade: mix(-4, -10, t),
        drop: mix(0.02, -0.015, t),
        grip: 'flat',
        // the heel of the hand on the edge, the fingers bent over it
        fingers: [45, 40, 15],
        hand: (s) => [-0.05, 0.44 + wristUp, s * 0.215],
        palm: () => down,
        point: () => [1, -0.07, 0],
        elbow: (s) => [-1, 0.2, s * 0.12],
        foot: (s) => plant(s, [0.72, 0, s * 0.1], { out: 6 }),
        knee: (s) => [0.3, 1, s * 0.1],
        gear: () => bench([-0.14, 0, 0], { across: true }),
      }
    },
  },
}
