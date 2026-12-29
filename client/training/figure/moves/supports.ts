// The body held up by the arms: push-ups against a wall, on one arm and leaning ahead, the dip over one bar, and supports
// on straight arms. The push-ups on rings are in ringpushups.ts.
import { bench, pullUpBar, ring, wall } from '../gear.ts'
import { solve } from '../skeleton.ts'
import { onBall, plant, wristUp } from '../stance.ts'
import { type Foot, type Move, type Pose, type Side, sides } from '../types.ts'
import { type V, X, Z, add, cos, front, lean, mix, mul, sin, sum } from '../vec.ts'
import { dipBars } from './pushups.ts'

const chestPress = { main: ['chest'], help: ['triceps', 'Deltoid, front'] }
const floorwards: V = [0, -1, 0]

// ---------------------------------------------------------------- push-ups

const ballsOnFloor: Move['touch'] = { 'ball L': 'floor', 'ball R': 'floor', 'toes L': 'floor', 'toes R': 'floor' }
/** From the ankles to the hips with the knees as good as straight. */
const legLong = 0.8586

/** The body in one line from the ankles up, leaning by `p`, on these feet `apart` from the middle. */
function inLine(p: number, foot: (s: Side) => Foot, apart: number): Pick<Pose, 'pel' | 'p' | 'head' | 'foot' | 'knee'> {
  const [x, y] = foot(1).ankle
  const reach = Math.sqrt(legLong ** 2 - (apart - 0.088) ** 2)
  return { pel: add([x, y, 0], mul(lean(p), reach)), p, head: p - 5, foot, knee: () => front(p) }
}
/** On the balls of the feet, which stay where they are (x = 0) while the heels, `lift` degrees up, turn on over them. */
export const plank = (p: number, lift: number, apart = 0.09) => inLine(p, (s) => onBall(s, [0, 0, s * apart], lift), apart)

// ---------------------------------------------------------------- supports

const [barHeight, barsApart] = [1.08, 0.27]

/** From the shoulder to the wrist with the elbow locked. */
const armLong = 0.5485
/** The same pose with the shoulders as high as the straight arms on what the hands hold push them. */
function onStraightArms(pose: Pose): Pose {
  let pel = pose.pel
  // (a few times: the shoulders shift a little on the ribs as the arms' slope changes)
  for (let i = 0; i < 4; i++) {
    const k = solve({ ...pose, pel })
    const [shoulder, wrist] = [k.sh(1), k.F.W1.o]
    const height = wrist[1] + Math.sqrt(armLong ** 2 - (shoulder[0] - wrist[0]) ** 2 - (shoulder[2] - wrist[2]) ** 2)
    pel = add(pel, [0, height - shoulder[1], 0])
  }
  return { ...pose, pel }
}

/** Tall on straight arms, the hands beside the hips at this height, the shoulders pushed down and the legs hanging. */
function support(t: number, height: number, apart: number, ahead = 0.03): Omit<Pose, 'palm' | 'gear'> {
  const p = 5
  return {
    pel: sum([ahead, height + 0.6, 0], mul(lean(p), -0.488), mul(front(p), 0.012)),
    p,
    head: 1,
    breath: t,
    drop: 0.03,
    hand: (s) => [0, height, s * apart],
    elbow: (s) => [-1, 0, s * 0.3],
    leg: (s) => [
      [0.03, -1, -s * 0.03],
      [-0.03, -1, -s * 0.03],
    ],
    flex: 45,
  }
}
const supporting = {
  kind: 'hold',
  yaw: 60,
  pitch: 8,
  main: ['triceps', 'Deltoid, front'],
  help: ['chest', 'Latissimus dorsi', 'Trapezius, lower part'],
} satisfies Partial<Move>

/**
 * Hands on rings, turned out by so many degrees: 0: the palms face each other, 90: they face ahead. The heels of the hands
 * are on the rings, the fingers round their outer side.
 */
export function onRings(out: number, hand: (s: Side) => V, up: (s: Side) => V): Pick<Pose, 'hand' | 'palm' | 'axis' | 'point' | 'gear'> {
  const [across, down] = [0.76, 0.65]
  return {
    hand,
    palm: (s) => [down * sin(out), -across, -s * down * cos(out)],
    axis: (s) => [cos(out), 0, s * sin(out)],
    point: (s) => [-across * sin(out), -down, s * across * cos(out)],
    gear: (k) => sides.flatMap((s, i) => ring(k.hands[i], k.hold[s].axis, up(s))),
  }
}
const ringSupport = (t: number, out: number, apart: number, ahead: number) =>
  onStraightArms({
    ...support(t, 1.05, apart, ahead),
    ...onRings(
      out,
      (s) => [0, 1.05, s * apart],
      (s) => [0, 2.6, s * 0.45],
    ),
  })

/** The bar of the straight-bar dip: a low one. */
const lowBar: V = [0, 1.25, 0]

export const supports: Record<string, Move> = {
  'wall-push-up': {
    kind: 'rep',
    yaw: 0,
    pitch: 8,
    ...chestPress,
    held: 'the wall it leans on',
    touch: { 'hand L': 'wall', 'hand R': 'wall', 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' },
    pose(t) {
      const face = 0.9
      return {
        ...inLine(mix(14, 30, t), (s) => plant(s, [0, 0, s * 0.1]), 0.1),
        grip: 'flat',
        hand: (s) => [face - wristUp, 1.315, s * 0.26],
        palm: () => X,
        point: (s) => [0, cos(20), s * sin(20)],
        blade: mix(3, -12, t),
        elbow: (s) => [-0.4, -1, s * 0.9],
        gear: () => wall(face, -1, { height: 2, width: 0.9 }),
      }
    },
  },
  'incline-one-arm-push-up': {
    kind: 'rep',
    yaw: 48,
    pitch: 12,
    main: ['chest', 'triceps'],
    help: ['Deltoid, front', 'abs', 'obliques'],
    one: 1,
    touch: { 'hand R': 'bench', 'hand L': 'low back', ...ballsOnFloor },
    pose(t) {
      return {
        ...plank(mix(49.3, 69, t), mix(42, 74, t), 0.3),
        grip: 'flat',
        hand: (s, k) => (s > 0 ? [1.12, 0.44 + wristUp, 0.155] : k.B(-0.125, 0.12, -0.03)),
        palm: (s, k) => (s > 0 ? floorwards : mul(k.spine(0.1).f, -1)),
        point: (s, k) => (s > 0 ? X : add(k.spine(0.1).r, mul(k.spine(0.1).u, 0.3))),
        blade: (s) => (s > 0 ? mix(3, -8, t) : -6),
        elbow: (s, k) => (s > 0 ? [-1, 1.2, 0.8] : add(mul(k.spine(0.1).r, -1), mul(k.spine(0.1).f, -0.6))),
        gear: () => bench([1.235, 0, 0], { across: true }),
      }
    },
  },
  'pseudo-planche-push-up': {
    kind: 'rep',
    yaw: 30,
    pitch: 10,
    main: ['chest', 'Deltoid, front'],
    help: ['triceps'],
    touch: { 'hand L': 'floor', 'hand R': 'floor', ...ballsOnFloor },
    pose(t) {
      // the weight is on the fingers' side of the hands, their heels just light
      const [out, up] = [50, 13]
      return {
        ...plank(mix(75, 88.3, t), mix(75.7, 64, t)),
        grip: 'flat',
        palm: (s) => [-sin(up) * cos(out), -cos(up), -s * sin(up) * sin(out)],
        hand: (s) => [1.045, wristUp + 0.011, s * 0.27],
        point: (s) => [cos(up) * cos(out), -sin(up), s * cos(up) * sin(out)],
        fingers: [-up, 0, 0],
        blade: mix(4, -6, t),
        elbow: (s) => [-1, 0.8, s * 0.5],
        gear: () => [],
      }
    },
  },
  'straight-bar-dip': {
    kind: 'rep',
    yaw: 35,
    pitch: 10,
    ...chestPress,
    // (it stands with the thighs' tops against the bar, and comes down until the bottom of the breastbone is on it)
    touch: {
      'hand L': 'pull-up bar',
      'hand R': 'pull-up bar',
      'thigh L': [['pull-up bar', 0, 0]],
      'thigh R': [['pull-up bar', 0, 0]],
      belly: [['pull-up bar', 1, 1]],
    },
    pose(t) {
      // The bar slides up along the front of the body, from the top of the thighs to the lower chest, while the chest
      // goes ahead over it and the legs swing ahead under it: that keeps the weight over the bar.
      const [p, up, deep] = [mix(21, 73, t ** 1.2), mix(-0.113, 0.295, t), mix(0.162, 0.125, t)]
      const legs = mix(4, 45, t * t)
      return {
        pel: sum(lowBar, mul(lean(p), -up), mul(front(p), -deep)),
        p,
        head: p * 0.6,
        blade: mix(0, -8, t),
        drop: mix(0.025, 0, t),
        hand: (s) => add(lowBar, [0, 0, s * 0.25]),
        // the heels of the hands on top of the bar, the fingers over its far side
        palm: () => [-0.6, -0.8, 0],
        point: () => [0.8, -0.6, 0],
        axis: () => Z,
        elbow: (s) => [-1, 0.3, s * 0.25],
        leg: (s) => [
          [sin(legs), -cos(legs), -s * 0.02],
          [sin(legs - 6), -cos(legs - 6), -s * 0.02],
        ],
        flex: 40,
        gear: () => pullUpBar(lowBar, 0.6),
      }
    },
  },
  'support-hold': {
    ...supporting,
    yaw: 42,
    touch: { 'hand L': 'bars', 'hand R': 'bars' },
    pose: (t) =>
      onStraightArms({
        ...support(t, barHeight, barsApart),
        axis: () => X,
        // the heel of the hand on top of the bar, the fingers round its outer side
        palm: (s) => [0, -0.6, -s * 0.8],
        point: (s) => [0.1, -0.8, s * 0.6],
        gear: () => dipBars(barHeight, barsApart),
      }),
  },
  'ring-support-hold': {
    ...supporting,
    held: 'the rings on their straps',
    touch: { 'hand L': 'rings', 'hand R': 'rings' },
    pose: (t) => ringSupport(t, 0, 0.26, 0.03),
  },
  'rto-support-hold': {
    ...supporting,
    help: [...supporting.help, 'biceps'],
    held: 'the rings on their straps',
    touch: { 'hand L': 'rings', 'hand R': 'rings' },
    pose: (t) => ringSupport(t, 80, 0.29, 0.07),
  },
}
