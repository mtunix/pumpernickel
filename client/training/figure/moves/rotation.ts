// Turning the upper arm in the shoulder: the rotator cuff's exercises.
import { anchor, band, cableStation, dumbbell, handle, rod } from '../gear.ts'
import { solve } from '../skeleton.ts'
import { plant } from '../stance.ts'
import type { Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { type V, X, Y, Z, add, at, cos, cross, mix, mul, norm, reject, sin, smooth, sub, sum } from '../vec.ts'

const standing = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' } as const

/**
 * A loop band hooked on a ring and held in the fist: it runs through the fist, and its two strands leave it above the
 * thumb and below the little finger. `slack`: how long the whole loop is unstretched.
 */
function loopBand(ring: V, hand: V, along: V, slack: number): Gear {
  const pull = norm(sub(ring, hand))
  const axis = norm(reject(along, pull))
  const p = (up: number, out: number) => sum(hand, mul(axis, up), mul(pull, out))
  const r = (up: number) => add(ring, mul(axis, up))
  const points = [r(0.008), p(0.05, 0.035), p(0.046, 0.008), p(0.03, 0), p(-0.03, 0), p(-0.046, 0.008), p(-0.05, 0.035), r(-0.008)]
  return band(points, slack, { across: cross(pull, axis), w: 0.014 })
}

/** The left arm, which has nothing to do, its hand on the hip. */
const handOnHip = (k: Skeleton): [V, V] => [k.R([-0.4, -1, -0.72]), k.R([0.5, -0.62, 0.66])]

/** Standing upright, the right elbow bent at the side and the forearm turned `angle` degrees outwards from straight ahead. */
function elbowAtSide(angle: number, out: number): Omit<Pose, 'gear'> {
  const fore: V = [cos(angle), 0, sin(angle)]
  return {
    pel: [0, 0.922, 0],
    p: 0,
    head: 0,
    blade: (s) => (s > 0 ? -3 : 0),
    drop: 0.004,
    arm: (s, k) => (s > 0 ? [[0.04, -1, out], fore] : handOnHip(k)),
    grip: (s) => (s > 0 ? 'bar' : 'flat'),
    palm: (s) => (s > 0 ? [sin(angle), 0, -cos(angle)] : [0.2, -0.3, 1]),
    axis: (s) => (s > 0 ? Y : undefined),
    foot: (s) => plant(s, [0, 0, s * 0.14], { out: 12 }),
    knee: (s) => [1, 0, s * 0.2],
  }
}

/** The wheel of a cable station at elbow height, an arm's length and more to the figure's side `s`; the frame faces it. */
function sideStation(k: Skeleton, s: Side, start: Skeleton): Gear[] {
  const from: V = [0.2, 1.09, s * 1.1]
  const held = (k: Skeleton) => handle(k.hands[1], Y, from)
  return [...held(k).gear, ...cableStation(from, held(k).eye, held(start).eye, { facing: [0, 0, -s], height: 1.5 })]
}

/** A towel rolled up between the right elbow and the ribs, front to back. */
const towel = (k: Skeleton): Gear => {
  const c = add(at(k.sh(1), k.F.F1.o, 0.8), [-0.04, 0, -0.071])
  return rod('towel', add(c, [-0.08, 0, 0]), add(c, [0.08, 0, 0]), 0.028, 'color', { soft: true })
}

const outward = (t: number) => mix(-50, 48, t)
const inward = (t: number) => mix(42, -44, t)

export const rotation: Record<string, Move> = {
  'band-external-rotation': {
    kind: 'lift',
    yaw: -16,
    pitch: 16,
    one: 1,
    main: ['Infraspinatus', 'Teres minor'],
    help: [],
    touch: { ...standing, 'upper arm R': 'towel', flank: 'towel' },
    pose(t) {
      const ring: V = [0.24, 1.1, -0.95]
      return {
        ...elbowAtSide(outward(t), 0.24),
        gear: (k) => [...anchor(ring, { away: [0, 0, -1] }), towel(k), loopBand(ring, k.hands[1], Y, 1.4)],
      }
    },
  },
  'cable-external-rotation': {
    kind: 'lift',
    yaw: -16,
    pitch: 13,
    one: 1,
    main: ['Infraspinatus', 'Teres minor'],
    help: [],
    touch: standing,
    pose(t) {
      const pose = (t: number): Pose => ({ ...elbowAtSide(outward(t), 0.08), gear: () => [] })
      return { ...pose(t), gear: (k) => sideStation(k, -1, solve(pose(0))) }
    },
  },
  'band-internal-rotation': {
    kind: 'lift',
    yaw: 62,
    pitch: 18,
    one: 1,
    through: true,
    main: ['Subscapularis'],
    help: [],
    touch: standing,
    pose(t) {
      const ring: V = [0.2, 1.1, 1.25]
      return {
        ...elbowAtSide(inward(t), 0.12),
        gear: (k) => [...anchor(ring, { away: [0, 0, 1] }), loopBand(ring, k.hands[1], Y, 1.4)],
      }
    },
  },
  'cable-internal-rotation': {
    kind: 'lift',
    yaw: 62,
    pitch: 18,
    one: 1,
    through: true,
    main: ['Subscapularis'],
    help: [],
    touch: standing,
    pose(t) {
      const pose = (t: number): Pose => ({ ...elbowAtSide(inward(t), 0.12), gear: () => [] })
      return { ...pose(t), gear: (k) => sideStation(k, 1, solve(pose(0))) }
    },
  },
  'band-external-rotation-90': {
    kind: 'lift',
    yaw: -28,
    pitch: 12,
    one: 1,
    main: ['Infraspinatus', 'Teres minor'],
    help: ['Deltoid, rear', 'Deltoid, side'],
    touch: standing,
    pose(t) {
      const ring: V = [1.15, 1.05, 0.42]
      const up = mix(0, 88, t)
      return {
        ...elbowAtSide(0, 0),
        blade: (s) => (s > 0 ? -6 : 0),
        // the elbow out at shoulder height, a little ahead of the body; the forearm turns up about it
        arm: (s, k) =>
          s > 0
            ? [
                [0.3, 0.02, 1],
                [cos(up), sin(up), 0],
              ]
            : handOnHip(k),
        palm: (s) => (s > 0 ? [sin(up), -cos(up), 0] : [0.2, -0.3, 1]),
        axis: (s) => (s > 0 ? Z : undefined),
        gear: (k) => [...anchor(ring, { away: X }), loopBand(ring, k.hands[1], Z, 1.35)],
      }
    },
  },
  'side-lying-external-rotation': {
    kind: 'lift',
    yaw: -145,
    pitch: 30,
    one: 1,
    main: ['Infraspinatus', 'Teres minor'],
    help: [],
    touch: {
      'thigh L': 'floor',
      flank: 'elbow R',
      'shoulder L': 'floor',
      'elbow L': 'floor',
      'hand L': 'floor',
      'knee L': 'floor',
      'ball L': 'floor',
      'knee R': 'knee L',
      head: 'upper arm L',
    },
    pose(t) {
      const angle = mix(-22, 58, t)
      return {
        pel: [0, 0.205, 0],
        p: 0,
        roll: -90.4,
        head: 0,
        tilt: -34, // the head lies on the lower arm
        // the lower arm lies straight on past the head, its shoulder pulled ahead from under the body
        blade: (s) => (s > 0 ? 0 : 17.5),
        arm: (s, k) =>
          s > 0
            ? [k.R([0, -1, -0.05]), k.R([cos(angle), 0, sin(angle)])]
            : [
                [0.12, -0.008, -1],
                [0.12, -0.036, -1],
              ],
        elbow: () => [-1, -0.4, 0], // (the working one's bend shows its own)
        point: (s) => (s < 0 ? [0.2, -0.1, -1] : undefined),
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        palm: (s, k) => (s > 0 ? k.R([sin(angle), 0, -cos(angle)]) : [0, -1, 0]),
        axis: (s, k) => (s > 0 ? k.R(Y) : undefined),
        leg: (s) =>
          s > 0
            ? [
                [0.6, -0.292, 1],
                [-0.75, -0.14, 1],
              ]
            : [
                [0.6, -0.138, 1],
                [-0.75, -0.022, 1],
              ],
        flex: 15,
        gear: (k) => dumbbell(k.hands[1], k.hold[1].axis, { kg: 3, size: 0.7 }),
      }
    },
  },
  'cuban-press': {
    kind: 'lift',
    seconds: 6,
    keys: 30,
    yaw: -50,
    pitch: 10,
    main: ['Infraspinatus', 'Teres minor', 'Supraspinatus', 'Deltoid, side', 'Deltoid, front', 'Deltoid, rear'],
    help: [],
    touch: standing,
    pose(t) {
      // elbows out to shoulder height, forearms turned up about them, then the press
      const raised = 12 + 76 * smooth(t / 0.36) + 80 * smooth((t - 0.58) / 0.42)
      const turned = 8 + 172 * smooth((t - 0.26) / 0.46)
      return {
        pel: [0, 0.922, 0],
        p: 0,
        head: 0,
        palm: () => [-cos(turned), -sin(turned), 0],
        axis: () => Z,
        arm: (s) => [
          [mix(0.45, 0.2, smooth(t / 0.36)), -cos(raised), s * sin(raised)],
          [sin(turned), -cos(turned), 0],
        ],
        foot: (s) => plant(s, [0, 0, s * 0.14], { out: 12 }),
        knee: (s) => [1, 0, s * 0.2],
        gear: (k) => ([-1, 1] as const).flatMap((s, i) => dumbbell(k.hands[i], k.hold[s].axis, { kg: 3, size: 0.75 })),
      }
    },
  },
  'prone-w-raise': {
    kind: 'lift',
    rest: 1,
    yaw: 35,
    pitch: 18,
    main: ['Infraspinatus', 'Teres minor'],
    help: ['Trapezius, middle part', 'Trapezius, lower part', 'Rhomboids', 'Deltoid, rear'],
    touch: {
      hips: 'floor',
      chest: 'floor',
      head: 'floor',
      'knee L': 'floor',
      'knee R': 'floor',
      'toes L': 'floor',
      'toes R': 'floor',
      'hand L': [['floor', 0, 0]],
      'hand R': [['floor', 0, 0]],
    },
    pose(t) {
      return {
        pel: [0, 0.108, 0],
        p: 87.5,
        head: 88,
        nod: 0.042, // the forehead on the floor
        blade: mix(2, -16, t),
        drop: mix(0, 0.015, t),
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: (s) => [1, 0, s * 0.35],
        hand: (s) => [0.52, mix(0.024, 0.16, t), s * mix(0.48, 0.45, t)],
        elbow: (s) => [-1, mix(-0.18, 0.12, t), s * 0.5],
        leg: (s) => [
          [-1, -0.092, s * 0.05],
          [-1, -0.03, s * 0.02],
        ],
        flex: 61,
        gear: () => [],
      }
    },
  },
}
