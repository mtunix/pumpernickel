// The hard pull-ups: the chest to the bar, on rings in a false grip, on one arm; and the muscle-ups, which go on over the bar.
import { band, pullUpBar, ring, step } from '../gear.ts'
import { size } from '../skeleton.ts'
import { within } from '../stance.ts'
import { type Foot, type Gear, type Move, type Pose, type Side, type Skeleton, sides } from '../types.ts'
import { type V, X, Z, add, at, clamp, cos, front, lean, mix, mul, norm, reach, sin, smooth, sub, sum, table } from '../vec.ts'
import { evenly, footAt, longLeg } from './pulls.ts'

// What a pull from above works: the back's side and the blades' lower fixers, with the elbow's benders.
const back = ['lats', 'Trapezius, lower part', 'Rhomboids']
const benders = ['Biceps, long head', 'Biceps, short head', 'Brachialis']

const barUp = 2.25
const bar: V = [0, barUp, 0]
const onBar = { 'hand L': 'pull-up bar', 'hand R': 'pull-up bar' } as const

/** Where the hips are when something is `ahead` of the spine and `up` from the hips of a trunk leaning by p. */
const hipsFrom = (thing: V, ahead: number, up: number, p: number): V => sum(thing, mul(lean(p), -up), mul(front(p), -ahead))

// ---------- on both arms ----------

/** Overhand from long arms (0) until the bar is at the chest (1), leaning back. */
function chestToBar(t: number): Omit<Pose, 'gear'> {
  const wide = 0.3
  const early = smooth(t / 0.85)
  const p = mix(0, -27, early)
  const start = barUp - 0.556 - Math.sqrt(0.378 - (wide - 0.165) ** 2)
  const end = hipsFrom(bar, 0.146, 0.42, -27)
  const pel: V = [mix(0, end[0], early), mix(start, end[1], t), 0]
  return {
    pel,
    p,
    head: mix(0, -14, early),
    blade: mix(0, -19, smooth(t)),
    drop: mix(-0.004, 0.018, smooth(t / 0.5)),
    palm: () => X,
    axis: () => Z,
    hand: (s) => [0, barUp, s * wide],
    elbow: (s) => [mix(-0.1, -0.5, t), -1, s * mix(0.75, 0.6, t)],
    foot: (s) => longLeg(pel, s, mix(0.02, 0.2, early)),
    knee: () => X,
  }
}

// ---------- on the right arm ----------

const underhand: V = [-1, 0, 0]
/**
 * Hanging from the right hand alone, palm towards the face, and up to the chin over the bar: the shoulder comes down
 * first, then the elbow. The weight stays under the hand, so the trunk leans away from it, and it turns a little.
 * `alone`: 0 when the other hand takes its share.
 */
function onOneArm(up: number, alone = 1): Pick<Pose, 'pel' | 'p' | 'turn' | 'roll' | 'look' | 'head' | 'tilt' | 'foot' | 'knee'> & { right: Arm } {
  const early = smooth(up / 0.8)
  const over = smooth((up - 0.8) / 0.2)
  const p = mix(-1, -17, early) + 3 * over
  const turn = -alone * mix(9, 17, smooth(up))
  const pel: V = [mix(0, -0.006, early), mix(1.057 + (1 - alone) * 0.026, barUp - 0.52, up), mix(0.025, 0.02, up)]
  return {
    pel,
    p,
    turn,
    roll: -alone * mix(8, 7, up),
    head: mix(0, -6, smooth(up / 0.7)) - 3 * over,
    look: -turn * 0.6,
    tilt: alone * 5,
    foot: (s) => longLeg(pel, s, mix(0.03, 0.17, early) + s * 0.012),
    knee: () => X,
    right: {
      blade: mix(2, -14, smooth(up)),
      drop: mix(-0.022, 0.014, smooth(up / 0.35)),
      palm: underhand,
      axis: Z,
      hand: bar,
      elbow: [1, -1, mix(0.45, 0.4, up)],
    },
  }
}
/** From the ankle to the ball of a foot so tipped. */
const footBall = (tipped: number): V => sub([0, 0, 0], footAt([0, 0, 0], tipped).ankle)
/**
 * The way back up over a box, a foot after the other: `on` is how far this foot is on it (0: hanging free under the hips),
 * `box` the place of its ball there: ahead, the box's top, to the side; `push` 1: up on the toes.
 */
function toBox(s: Side, on: number, push: number, free: V, tipped: number, box: V): Foot {
  const lands = smooth((on - 0.55) / 0.45)
  const heel = mix(4, 36, push)
  // up in front of the box first, then over its edge
  const ball: V = [
    mix(free[0], box[0], smooth((on - 0.4) / 0.6)),
    mix(free[1], box[1] + 0.013, smooth(on / 0.75)) + 0.1 * sin(180 * smooth(on)),
    mix(free[2], s * box[2], on),
  ]
  return footAt(ball, mix(tipped, heel, lands), heel * smooth(on))
}
type Arm = { blade: number; drop: number; palm: V; axis: V; hand: V; elbow: V }
/** A free left hand beside the body, open. */
const beside = (k: Skeleton): V => k.B(0.02, -0.045, -0.24)

/** Where the towel is held: so far beside the pulling hand and below the bar. */
const onTowel: V = [0, barUp - 0.33, -0.27]
/** A towel laid over the bar, in folds: spread on the bar, gathered in the fist, and its ends hanging loose below. */
function towel(): Gear[] {
  const [folds, loose] = [7, 0.3]
  return Array.from({ length: folds }, (_, i) => {
    const u = (i / (folds - 1)) * 2 - 1
    const side = (from: 1 | -1): V[] => {
      const held = add(onTowel, [from * 0.007 * (1 - 0.4 * u * u), 0, u * 0.009])
      return [
        add(held, [from * 0.02 + 0.03, -loose - 0.03 * from, u * 0.06]),
        add(held, [from * 0.012 + 0.02, -loose / 2, u * 0.045]),
        add(held, [from * 0.002 + 0.003, -0.055, u * 0.008]),
        held,
        add(held, [from * 0.002, 0.055, u * 0.006]),
        [from * 0.017, barUp - 0.12, onTowel[2] + u * 0.045],
      ]
    }
    const over = [0, 45, 90, 135, 180].map((a): V => [0.0215 * cos(a), barUp + 0.0215 * sin(a), onTowel[2] + u * 0.06])
    return {
      ...band([...side(1), ...over, ...side(-1).reverse()], 0, { across: Z, w: 0.012, part: 'towel', joins: ['pull-up bar'] }),
      h: 0.004,
      w: 0.012,
      mat: 'color',
    }
  })
}

// ---------- on rings ----------

const ringsFrom = (s: Side): V => [0, 3.45, s * 0.3]
/** A ring's lowest point, this far ahead and to the side: as high as its strap lets it hang. */
function hung(s: Side, x: number, z: number): V {
  const from = ringsFrom(s)
  return [x, from[1] - Math.sqrt((from[1] - barUp) ** 2 - (x - from[0]) ** 2 - (z - Math.abs(from[2])) ** 2), s * z]
}
/**
 * A hand on top of its ring: `away` is which way its knuckles point, in degrees from straight in to the other hand (0) by
 * ahead (90) to straight out (180); `tipped` how far they point down. The ring turns with it.
 */
function onRing(s: Side, away: number, tipped: number, heel = 0) {
  const level: V = [sin(away), 0, -s * cos(away)]
  const across: V = [cos(away), 0, s * sin(away)]
  const point = add(mul(level, cos(tipped)), [0, -sin(tipped), 0])
  const palm: V = add(mul(level, -sin(tipped)), [0, -cos(tipped), 0])
  // in a false grip the ring runs aslant from the forefinger to the heel of the hand
  return { point, palm, axis: norm(add(mul(across, cos(heel)), mul(point, -sin(heel)))) }
}

// ---------- muscle-ups ----------

/**
 * From long arms under a bar (0) over it to straight arms on it (1), palms away from the face: where the bar is on the
 * trunk (so far ahead of the spine, so high over the hips), how far the trunk leans, the legs' way ahead of straight down,
 * and how the hand turns over the bar: its knuckles point up at 90, ahead at 0.
 * The stations: long arms; the pull (1-3); the bar at the lower chest (4); the elbows turn over (5); the bottom of the
 * dip (6); the press (7-9); straight arms.
 */
const overStations = {
  ahead: [0, 0.06, 0.12, 0.155, 0.16, 0.156, 0.152, 0.148, 0.14, 0.132, 0.128],
  high: [1.155, 0.98, 0.8, 0.6, 0.42, 0.33, 0.285, 0.22, 0.11, 0, -0.08],
  lean: [0, -6, -14, -21, -22, 2, 30, 32, 26, 16, 8],
  legs: [3, 8, 16, 24, 28, 24, 12, 4, -1, -5, -8],
  hand: [88, 86, 80, 66, 42, 18, 2, -6, -13, -20, -25],
}
const overMuscles = { main: ['lats', 'Rhomboids', 'Trapezius, lower part', 'chest'], help: ['triceps', ...benders, 'Deltoid, front'] }
/** `upright` 1: the trunk nearly straight up all the way, as when the legs help from a box. */
function overTheBar(u: number, bar: V, upright = 0): Omit<Pose, 'gear' | 'foot' | 'leg' | 'knee'> & { legs: number } {
  const now = (stations: number[]) => table(stations, u)
  const p = now(overStations.lean) * (1 - 0.55 * upright)
  const wide = 0.29
  const turned = now(overStations.hand)
  const turning = smooth((u - 0.3) / 0.3)
  return {
    pel: hipsFrom(bar, now(overStations.ahead), now(overStations.high), p),
    p,
    head: p * 0.5,
    blade: mix(0, -14, smooth(u / 0.4)) + 14 * smooth((u - 0.6) / 0.4),
    drop: mix(-0.004, 0.016, smooth(u / 0.4)),
    axis: () => Z,
    point: (s) => norm([cos(turned), sin(turned), s * 0.2 * Math.max(0, sin(turned))]),
    palm: () => [sin(turned), -cos(turned), 0],
    hand: (s) => add(bar, [0, 0, s * wide]),
    // both elbows go from under the bar back behind the body, and so over it
    elbow: (s) => norm([-mix(0.1, 1, turning), mix(-1, 0.15, turning), s * mix(0.75, 0.3, turning)]),
    legs: now(overStations.legs),
  }
}

/**
 * The same on rings, in a false grip: `side` is how far each is from the middle, `away` and `tipped` how the hand on it is
 * turned (onRing). The rings stay at the chest, turn from palms facing each other to palms down as the elbows go up behind,
 * and out again on straight arms.
 */
const ringStations = {
  ahead: [0, 0.06, 0.11, 0.145, 0.15, 0.148, 0.14, 0.125, 0.105, 0.088, 0.075],
  high: [1.088, 0.94, 0.77, 0.575, 0.41, 0.32, 0.27, 0.2, 0.08, -0.05, -0.13],
  side: [0.22, 0.215, 0.21, 0.205, 0.205, 0.215, 0.235, 0.245, 0.255, 0.265, 0.275],
  lean: [0, -6, -14, -20, -22, 0, 29, 33, 27, 17, 9],
  legs: [3, 8, 16, 23, 26, 23, 11, 3, -2, -5, -6],
  away: [6, 8, 12, 20, 35, 65, 95, 120, 145, 165, 180],
  tipped: [-22, -16, -8, 2, 8, 8, 10, 16, 24, 31, 36],
}

export const overBar: Record<string, Move> = {
  'chest-to-bar-pull-up': {
    kind: 'lift',
    yaw: -38,
    held: 'the bar',
    main: back,
    help: benders,
    touch: { ...onBar, chest: [['pull-up bar', 1, 1]] },
    pose: (t) => ({ ...chestToBar(t), gear: () => pullUpBar(bar) }),
  },

  'one-arm-pull-up': {
    kind: 'lift',
    seconds: 5,
    yaw: -26,
    held: 'the bar',
    main: [...back, ...benders],
    help: ['forearms'],
    one: 1,
    touch: { 'hand R': 'pull-up bar' },
    pose(t) {
      const { right, ...body } = onOneArm(t)
      return {
        ...body,
        blade: (s) => (s > 0 ? right.blade : mix(0, -6, t)),
        drop: (s) => (s > 0 ? right.drop : 0),
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        fingers: [16, 24, 12],
        palm: (s, k) => (s > 0 ? right.palm : k.spine(0.1).r),
        axis: (s) => (s > 0 ? right.axis : undefined),
        hand: (s, k) => (s > 0 ? right.hand : beside(k)),
        elbow: (s, k) => (s > 0 ? right.elbow : sum(mul(k.spine(0.3).f, -1), mul(k.spine(0.3).r, -0.6))),
        gear: () => pullUpBar(bar, 0.95),
      }
    },
  },

  'assisted-one-arm-pull-up': {
    kind: 'lift',
    seconds: 5,
    yaw: -52,
    held: 'the bar',
    main: [...back, ...benders],
    help: ['forearms'],
    one: 1,
    touch: { 'hand R': 'pull-up bar', 'hand L': 'towel' },
    pose(t) {
      const { right, ...body } = onOneArm(t, 0.6)
      return {
        ...body,
        blade: (s) => (s > 0 ? right.blade : mix(0, -6, t)),
        drop: (s) => (s > 0 ? right.drop : 0),
        rad: (s) => (s > 0 ? 0.0145 : 0.013),
        palm: (s) => (s > 0 ? right.palm : Z),
        axis: (s) => (s > 0 ? right.axis : [0, 1, 0]),
        hand: (s) => (s > 0 ? right.hand : onTowel),
        // from pulling down on the towel to pressing down on it
        elbow: (s) => (s > 0 ? right.elbow : [mix(-0.3, -1, t), mix(-1, 0.2, t), -0.7]),
        gear: () => [...pullUpBar(bar), ...towel()],
      }
    },
  },

  'negative-one-arm-pull-up': {
    kind: 'loop',
    seconds: 11,
    keys: 90,
    yaw: -26,
    held: 'the bar',
    main: [...back, ...benders],
    help: ['forearms'],
    one: 1,
    touch: { 'hand R': 'pull-up bar', 'hand L': [['pull-up bar', 0.81, 0.86]], 'ball R': [['box', 0.75, 0.84]], 'ball L': [['box', 0.79, 0.84]] },
    pose(t) {
      // slowly and evenly down on the right arm, then the feet up on the box and the left hand to the bar, and up on both
      const push = smooth((t - 0.765) / 0.155)
      const both = smooth((t - 0.635) / 0.15) - smooth((t - 0.864) / 0.136)
      const closed = smooth((t - 0.785) / 0.035) - smooth((t - 0.862) / 0.035)
      const { right, ...body } = onOneArm(1 - evenly(t / 0.62) + push, 1 - 0.7 * both)
      const top = 0.58
      const free = (k: Skeleton): V => {
        const way = at(beside(k), add(bar, [0.04, -0.052, -0.27]), both)
        return within(k.sh(-1), add(way, [0.3 * sin(180 * both ** 1.2), 0, 0]))
      }
      const pole = (k: Skeleton): V => at(sum(mul(k.spine(0.3).f, -1), mul(k.spine(0.3).r, -0.6)), [1, -1, -0.3], both)
      return {
        ...body,
        blade: (s) => (s > 0 ? right.blade : -4),
        drop: (s) => (s > 0 ? right.drop : 0),
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        palm: (s, k) => (s > 0 ? right.palm : at(k.spine(0.1).r, [-1, 0, 0.12], both)),
        axis: (s) => (s > 0 ? right.axis : undefined),
        // the free hand goes up ahead of the body and takes the bar from in front, its fingers over it
        fingers: [mix(16, 60, closed), mix(24, 68, closed ** 1.5), mix(12, 36, closed ** 1.5)],
        hand: (s, k) => (s > 0 ? right.hand : free(k)),
        // on the bar the hand hooks over it, however the forearm comes up to it
        point: (s, k) => {
          if (s > 0) return undefined
          const { middle, end } = reach(k.sh(-1), free(k), pole(k), size.arm, size.fore)
          return at(norm(sub(end, middle)), [-0.15, 1, 0], closed)
        },
        elbow: (s, k) => (s > 0 ? right.elbow : pole(k)),
        foot: (s) => {
          const wait = s > 0 ? 0 : 0.04
          const on = clamp((t - 0.6 - wait) / 0.15) - clamp((t - 0.832) / 0.12)
          const free = longLeg(body.pel, s, 0.1)
          return toBox(s, on, push, add(free.ankle, 'ball' in free ? free.ball : [0, 0, 0]), 48, [0.33, top, 0.095])
        },
        knee: (s) => [1, 0, s * 0.12],
        gear: () => [...pullUpBar(bar, 0.95), ...step([0.452, 0, 0], top, [0.19, 0.26], 'box')],
      }
    },
  },

  'false-grip-pull-up': {
    kind: 'lift',
    yaw: -38,
    held: 'the rings on their straps',
    main: back,
    help: [...benders, 'forearms'],
    touch: { 'hand L': 'rings', 'hand R': 'rings' },
    pose(t) {
      const early = smooth(t / 0.85)
      const p = mix(0, -22, early)
      const at1 = hung(1, 0.02, 0.2)
      const end = hipsFrom([at1[0], at1[1], 0], 0.142, 0.4, -22)
      const pel: V = [mix(0, end[0], early), mix(1.163, end[1], t), 0]
      const grip = (s: Side) => onRing(s, mix(6, 25, smooth(t)), mix(-22, 8, smooth(t)), 28)
      return {
        pel,
        p,
        head: mix(0, -10, early),
        blade: mix(0, -17, smooth(t)),
        drop: mix(-0.004, 0.016, smooth(t / 0.5)),
        point: (s) => grip(s).point,
        palm: (s) => grip(s).palm,
        axis: (s) => grip(s).axis,
        hand: (s) => hung(s, 0.02 * t, mix(0.22, 0.2, t)),
        elbow: (s) => [mix(-0.1, -0.5, t), -1, s * mix(0.7, 0.3, t)],
        foot: (s) => longLeg(pel, s, mix(0.02, 0.18, early)),
        knee: () => X,
        gear: (k) => sides.flatMap((s, i) => ring(k.hands[i], k.hold[s].axis, ringsFrom(s))),
      }
    },
  },

  'bar-muscle-up': {
    kind: 'lift',
    seconds: 6,
    keys: 64,
    yaw: 32,
    pitch: 8,
    held: 'the bar',
    ...overMuscles,
    touch: onBar,
    pose(t) {
      const { legs, ...body } = overTheBar(t, bar)
      return {
        ...body,
        leg: (s) => [
          [sin(legs + 4), -cos(legs + 4), s * 0.03],
          [sin(legs - 6), -cos(legs - 6), 0],
        ],
        flex: 48,
        gear: () => pullUpBar(bar),
      }
    },
  },

  'ring-muscle-up': {
    kind: 'lift',
    seconds: 6,
    keys: 64,
    yaw: 32,
    pitch: 8,
    held: 'the rings on their straps',
    ...overMuscles,
    touch: { 'hand L': 'rings', 'hand R': 'rings' },
    pose(t) {
      const now = (stations: number[]) => table(stations, t)
      const p = now(ringStations.lean)
      const legs = now(ringStations.legs)
      const at1 = hung(1, 0, now(ringStations.side))
      const turning = smooth((t - 0.3) / 0.3)
      const grip = (s: Side) => onRing(s, now(ringStations.away), now(ringStations.tipped), 28 * (1 - smooth((t - 0.35) / 0.35)))
      return {
        pel: hipsFrom([at1[0], at1[1], 0], now(ringStations.ahead), now(ringStations.high), p),
        p,
        head: p * 0.5,
        blade: mix(0, -14, smooth(t / 0.4)) + 14 * smooth((t - 0.6) / 0.4),
        drop: mix(-0.004, 0.018, smooth(t / 0.4)),
        point: (s) => grip(s).point,
        palm: (s) => grip(s).palm,
        axis: (s) => grip(s).axis,
        hand: (s) => hung(s, 0, now(ringStations.side)),
        elbow: (s) => norm([-mix(0.1, 1, turning), mix(-1, 0.15, turning), s * mix(0.7, 0.15, turning)]),
        leg: (s) => [
          [sin(legs + 4), -cos(legs + 4), s * 0.03],
          [sin(legs - 6), -cos(legs - 6), 0],
        ],
        flex: 48,
        gear: (k) => sides.flatMap((s, i) => ring(k.hands[i], k.hold[s].axis, ringsFrom(s))),
      }
    },
  },

  'negative-muscle-up': {
    kind: 'loop',
    seconds: 9,
    keys: 110,
    yaw: 24,
    pitch: 8,
    held: 'the bar',
    ...overMuscles,
    touch: { ...onBar, 'ball R': [['box', 0.76, 0.81]], 'ball L': [['box', 0.795, 0.81]] },
    pose(t) {
      // slowly down from straight arms on the bar to long arms under it; then up a little, the feet on the box, and on with their help
      const low: V = [0, 1.86, 0]
      const u = 1 - evenly(t / 0.59) + 0.22 * smooth((t - 0.6) / 0.11) + 0.78 * smooth((t - 0.75) / 0.21)
      const { legs, ...body } = overTheBar(u, low, smooth((t - 0.58) / 0.1) - smooth((t - 0.86) / 0.1))
      const top = 0.72
      // under so low a bar the knees bend, and the shins go back
      const folded = smooth((0.8 - u) / 0.65)
      const thigh = mix(legs, 27, folded) + 4
      const back = 9 + 88 * folded - thigh
      const tipped = back + 38
      const push = smooth((t - 0.76) / 0.08)
      return {
        ...body,
        foot: (s) => {
          const wait = s > 0 ? 0 : 0.035
          const on = smooth((t - 0.64 - wait) / 0.12) - smooth((t - 0.797) / 0.145)
          const hanging = sum(body.pel, [0, 0, s * 0.09], mul([sin(thigh), -cos(thigh), 0], size.thigh), mul([-sin(back), -cos(back), 0], size.shin))
          const heel = mix(4, 36, push)
          // in an arc through under the body and over the box's edge
          const [from, over, to]: V[] = [add(hanging, footBall(tipped)), [0.25, top + 0.15, s * 0.1], [0.43, top + 0.013, s * 0.1]]
          const ball = at(at(from, over, on), at(over, to, on), on)
          return footAt(ball, mix(tipped, heel, smooth(on / 0.7)), heel * smooth((on - 0.6) / 0.4))
        },
        knee: (s) => [1, 0.5, s * 0.1],
        gear: () => [...pullUpBar(low), ...step([0.592, 0, 0], top, [0.19, 0.26], 'box')],
      }
    },
  },
}
