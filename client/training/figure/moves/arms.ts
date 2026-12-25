// Curls and extensions of the arms. The upper arm stays where it is and the forearm turns about the elbow, so what the
// hands hold goes round it in an arc.
import { adjustableBench, anchor, band, barbell, bench, box, cableBar, cableStation, dumbbell, handle, rod, rope, table } from '../gear.ts'
import { size, solve } from '../skeleton.ts'
import { plant } from '../stance.ts'
import { type Gear, type Move, type Pose, type Skeleton, sides } from '../types.ts'
import { type V, X, Y, Z, add, at, cos, dot, len, lean, mix, mul, norm, reach, sin, sub, sum } from '../vec.ts'

const elbowFlexors = ['Biceps, long head', 'Biceps, short head', 'Brachialis']
const standing: Move['touch'] = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' }

/** A direction so many degrees ahead of straight down (90: level, 180: up), and `out` of its length to the side. */
const swing = (degrees: number, out = 0): V => {
  const c = Math.sqrt(1 - out * out)
  return [sin(degrees) * c, -cos(degrees) * c, out]
}
/** Which way the palm faces when the forearm is `degrees` ahead of straight down: ahead and then up, or (down) the other way. */
const palmUp = (degrees: number): V => [cos(degrees), sin(degrees), 0]
const palmDown = (degrees: number): V => mul(palmUp(degrees), -1)

/** Upright on both feet, knees soft: everything of a standing pose but the arms and what they hold. */
const upright = (p = 2, x = 0): Pick<Pose, 'pel' | 'p' | 'head' | 'foot'> => ({
  pel: [x, 0.926, 0],
  p,
  head: p * 0.5,
  foot: (s) => plant(s, [0, 0, s * 0.12], { out: 12 }),
})

type Body = Omit<Pose, 'gear'>
const middleOf = (k: Skeleton) => at(k.hands[0], k.hands[1], 0.5)
/** Where the hands are in a pose: a cable needs to know where they started. */
const handsOf = (body: Body) => middleOf(solve({ ...body, gear: () => [] }))

/** A barbell in both hands. */
const barIn = (k: Skeleton) => barbell(middleOf(k), { plate: 0.13, kg: 25 })
/** A dumbbell in every hand. */
const dumbbells = (k: Skeleton) => sides.flatMap((s, i) => dumbbell(k.hands[i], k.hold[s].axis, { kg: 9, size: 0.85 }))

/**
 * The upper arm at `ahead` degrees from hanging (180: overhead, -70: along a trunk that leans ahead) and the forearm
 * `bent` degrees on from it. `out` and `close` are how much of upper arm and forearm goes to the side.
 */
const arm = (ahead: number, bent: number, out = 0.1, close = out): Pick<Pose, 'arm'> => ({
  arm: (s) => [swing(ahead, s * out), swing(ahead + bent, s * close)],
})

/**
 * A rope in both hands on a cable from `pulley`: its two halves always as long, their ring where the cable pulls it.
 * They run free as far as 5 cm before the middle of the fist (as `rope` draws them), so `long` is up to there.
 */
function ropeOn(pulley: V, k: Skeleton, long = 0.3): { eye: V; gear: Gear[] } {
  const [left, right] = sides.map((s) => {
    const { c, axis } = k.hold[s]
    return add(c, mul(axis, dot(axis, sub(pulley, c)) > 0 ? 0.05 : -0.05))
  })
  const middle = at(left, right, 0.5)
  const half = len(sub(right, left)) / 2
  const eye = add(middle, mul(norm(sub(pulley, middle)), Math.sqrt(long * long - half * half)))
  return {
    eye,
    gear: rope(
      eye,
      sides.map((s) => k.hold[s]),
    ),
  }
}

/**
 * A preacher bench: a seat, and a pad that slopes down ahead at `slope` degrees for upper arms that come from the height
 * and place of `shoulder`; its post and foot between the shins.
 */
function preacherBench(shoulder: V, slope: number): Gear[] {
  const part = 'preacher bench'
  const down = swing(slope)
  const up: V = [cos(slope), sin(slope), 0] // out of the pad's face
  const face = add(shoulder, mul(up, -0.05))
  const c = sum(face, mul(down, 0.3), mul(up, -0.03))
  return [
    box(part, c, [0.03, 0.16, 0.3], 'pad', [up, mul(down, -1), Z], { r: 0.012 }),
    rod(part, add(c, mul(up, -0.03)), [c[0], 0.04, 0], 0.026),
    box(part, [0, 0.5 - 0.03, 0], [0.16, 0.03, 0.17], 'pad', undefined, { r: 0.012 }),
    rod(part, [0, 0.45, 0], [0, 0.04, 0], 0.026),
    box(part, [0.215, 0.025, 0], [0.485, 0.02, 0.03]),
    box(part, [-0.27, 0.02, 0], [0.03, 0.02, 0.2]),
    box(part, [0.7, 0.02, 0], [0.03, 0.02, 0.2]),
  ]
}

export const arms: Record<string, Move> = {
  'triceps-pushdown': {
    kind: 'lift',
    yaw: -22,
    main: ['triceps'],
    help: [],
    touch: { ...standing, 'hand L': 'handle', 'hand R': 'handle' },
    pose(t) {
      const pulley: V = [0.56, 2.02, 0]
      const body = (t: number): Body => {
        const bent = mix(112, 7, t)
        return {
          ...upright(9, -0.045),
          ...arm(5, bent, 0.05, 0.02),
          palm: () => palmDown(5 + bent),
          axis: () => Z,
        }
      }
      const bar = (c: V) => cableBar(c, Z, pulley, 0.24)
      return {
        ...body(t),
        gear: (k) => {
          const now = bar(middleOf(k))
          return [...now.gear, ...cableStation(pulley, now.eye, bar(handsOf(body(0))).eye)]
        },
      }
    },
  },
  'overhead-triceps-extension': {
    kind: 'lift',
    yaw: 28,
    main: ['triceps'],
    help: [],
    touch: { ...standing, 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      return {
        ...upright(2),
        // the hands stay together, so the elbows come in a little as the arms straighten
        ...arm(173, mix(136, 8, t), mix(0.02, -0.15, t), mix(-0.4, -0.18, t)),
        grip: 'flat',
        // the palms lie flat under the upper head, the handle hangs between thumbs and forefingers
        palm: () => Y,
        point: (s) => [-1, 0, -s * 0.2],
        gear: (k) => dumbbell(add(middleOf(k), [-0.075, 0.025 - 0.067, 0]), Y, { kg: 16, size: 1.25 }),
      }
    },
  },
  'skull-crusher': {
    kind: 'rep',
    yaw: 42,
    pitch: 18,
    main: ['triceps'],
    help: [],
    touch: { ...standing, hips: 'bench', 'upper back': 'bench', head: 'bench', 'hand L': 'barbell', 'hand R': 'barbell' },
    pose(t) {
      const upper = 188 // a little towards the head, so the triceps never rests
      const bent = mix(6, 118, t)
      return {
        pel: [0.42, 0.44 + 0.143, 0],
        p: -93,
        head: -91,
        nod: -0.003,
        ...arm(upper, bent, 0.06, 0.03),
        palm: () => palmDown(upper + bent),
        axis: () => Z,
        foot: (s) => plant(s, [0.78, 0, s * 0.24], { out: 14 }),
        knee: (s) => [0.6, 1, s * 0.2],
        gear: (k) => [...bench([0, 0, 0], { length: 1.24 }), ...barIn(k)],
      }
    },
  },
  'triceps-kickback': {
    kind: 'lift',
    rest: 0.9,
    yaw: -18,
    main: ['triceps'],
    help: [],
    touch: { ...standing, 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      const p = 58
      return {
        pel: [-0.2, 0.87, 0],
        p,
        head: p * 0.75,
        foot: (s) => plant(s, [0, 0, s * 0.12], { out: 8 }),
        // the upper arms along the trunk, the elbows just above the back
        ...arm(-70, mix(78, 6, t), 0.17),
        palm: (s) => [0, 0, -s],
        gear: (k) => dumbbells(k),
      }
    },
  },
  'cable-overhead-triceps-extension': {
    kind: 'lift',
    yaw: 24,
    main: ['triceps'],
    help: [],
    held: 'the cable',
    touch: { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'hand L': 'handle', 'hand R': 'handle' },
    pose(t) {
      const pulley: V = [-1.05, 0.9, 0]
      const body = (t: number): Body => ({
        // a small step ahead
        pel: [0, 0.9, 0],
        p: 6,
        head: 6,
        foot: (s) => (s < 0 ? plant(s, [0.17, 0, s * 0.11], { out: 6 }) : plant(s, [-0.24, 0, s * 0.11], { out: 8, heel: 24 })),
        ...arm(166, mix(124, 6, t), mix(0, -0.12, t), mix(-0.28, -0.14, t)),
        palm: (s) => [0, 0, -s],
      })
      return {
        ...body(t),
        gear: (k) => {
          const now = ropeOn(pulley, k)
          const start = ropeOn(pulley, solve({ ...body(0), gear: () => [] }))
          return [...now.gear, ...cableStation(pulley, now.eye, start.eye, { facing: [1, 0, 0] })]
        },
      }
    },
  },
  'band-triceps-pushdown': {
    kind: 'lift',
    yaw: -22,
    main: ['triceps'],
    help: [],
    touch: { ...standing, 'hand L': 'band', 'hand R': 'band' },
    pose(t) {
      const ring: V = [0.42, 2.08, 0]
      return {
        ...upright(9, -0.045),
        ...arm(5, mix(112, 7, t), 0.05, 0.02),
        palm: (s) => [0, 0, -s],
        rad: 0.006,
        gear: (k) => {
          // one band through the ring, an end in each fist
          const [left, right] = sides.map((s) => {
            const { c, axis } = k.hold[s]
            const up = dot(axis, sub(ring, c)) > 0 ? axis : mul(axis, -1)
            return [add(c, mul(up, -0.07)), c, add(c, mul(up, 0.05))]
          })
          return [band([...left, ring, ...right.reverse()], 1.6, { across: Z }), ...anchor(ring)]
        },
      }
    },
  },
  'bodyweight-triceps-extension': {
    kind: 'rep',
    yaw: 12,
    main: ['triceps'],
    help: [],
    touch: { 'ball L': 'floor', 'ball R': 'floor', 'hand L': 'table', 'hand R': 'table' },
    pose(t) {
      const top = 0.85
      const edge = 1.455
      const p = mix(42, 53, t)
      // the whole body turns about the balls of the feet, in one line from ankles to head
      const ankle = plant(1, [0, 0, 0], { heel: p - 16 })
      const pel = add('ball' in ankle ? ankle.ankle : [0, 0, 0], mul(lean(p), 0.857))
      return {
        pel: [pel[0], pel[1], 0],
        p,
        head: p,
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: (s) => [1, 0, -s * 0.1],
        hand: (s) => [edge - 0.005, top + 0.022, s * 0.17],
        elbow: () => [0.2, -1, 0],
        foot: (s) => plant(s, [0, 0, s * 0.1], { heel: p - 16 }),
        gear: () => table([edge + 0.28, 0, 0], top, [0.28, 0.5]),
      }
    },
  },
  'biceps-curl': {
    kind: 'lift',
    yaw: 38,
    main: elbowFlexors,
    help: [],
    touch: { ...standing, 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      const bent = mix(8, 132, t)
      return {
        ...upright(),
        // just ahead of the body, so the inner heads clear the thighs
        ...arm(8, bent, 0.2, mix(0.2, 0.08, t)),
        palm: () => palmUp(8 + bent),
        axis: () => Z,
        gear: (k) => dumbbells(k),
      }
    },
  },
  'hammer-curl': {
    kind: 'lift',
    yaw: 38,
    main: elbowFlexors,
    help: ['Brachioradialis', 'Extensor carpi radialis', 'Flexor digitorum'],
    touch: { ...standing, 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      return {
        ...upright(),
        ...arm(3, mix(8, 128, t), 0.15),
        palm: (s) => [0, 0, -s],
        gear: (k) => dumbbells(k),
      }
    },
  },
  'barbell-curl': {
    kind: 'lift',
    yaw: 38,
    main: elbowFlexors,
    help: [],
    touch: { ...standing, 'hand L': 'barbell', 'hand R': 'barbell' },
    pose(t) {
      const bent = mix(10, 130, t)
      return { ...upright(), ...arm(8, bent, 0.08), palm: () => palmUp(8 + bent), axis: () => Z, gear: barIn }
    },
  },
  'cable-curl': {
    kind: 'lift',
    yaw: 24,
    main: elbowFlexors,
    help: [],
    touch: { ...standing, 'hand L': 'handle', 'hand R': 'handle' },
    pose(t) {
      const pulley: V = [0.72, 0.16, 0]
      const body = (t: number): Body => {
        const bent = mix(12, 128, t)
        return { ...upright(0, -0.03), ...arm(6, bent, 0.08), palm: () => palmUp(6 + bent), axis: () => Z }
      }
      const bar = (c: V) => cableBar(c, Z, pulley, 0.3)
      return {
        ...body(t),
        gear: (k) => {
          const now = bar(middleOf(k))
          return [...now.gear, ...cableStation(pulley, now.eye, bar(handsOf(body(0))).eye)]
        },
      }
    },
  },
  'incline-dumbbell-curl': {
    kind: 'lift',
    yaw: 30,
    main: elbowFlexors,
    help: [],
    touch: { ...standing, hips: 'bench', 'upper back': 'bench', head: 'bench', 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      const bent = mix(8, 130, t)
      return {
        pel: [0, 0.45 + 0.142, 0],
        p: -38,
        head: -37,
        nod: 0,
        // the forearms swing out a little, past the hips and the bench
        ...arm(0, bent, 0.21, mix(0.22, 0.1, t) + 0.11 * sin(180 * t)),
        palm: () => palmUp(bent),
        axis: () => Z,
        foot: (s) => plant(s, [0.42, 0, s * 0.24], { out: 12 }),
        knee: (s) => [1, 1, s * 0.3],
        gear: (k) => [...adjustableBench([0.09, 0.45, 0], 55), ...dumbbells(k)],
      }
    },
  },
  'concentration-curl': {
    kind: 'lift',
    rest: 0.9,
    yaw: 58,
    one: 1,
    main: elbowFlexors,
    help: [],
    touch: { ...standing, hips: 'bench', 'elbow R': 'thigh R', 'hand R': 'dumbbell', 'hand L': 'thigh L' },
    pose(t) {
      const bent = mix(8, 128, t)
      // the back of the arm rests on the thigh, so the forearm goes up in front of the body, towards the other side and then to the shoulder
      const across = norm([mix(0.8, 0.93, t), 0, mix(-0.6, -0.36, t)])
      return {
        pel: [0, 0.44 + 0.112, 0],
        p: 40,
        bend: 16,
        head: 46,
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        arm: (s, k) => {
          if (s > 0) return [[-0.12, -1, 0], add(mul(Y, -cos(bent)), mul(across, sin(bent)))]
          // the other hand on its own thigh, just above the knee
          const shoulder = k.sh(s)
          const { middle, end } = reach(shoulder, [0.21, 0.6, -0.3], [-0.2, 0.1, -1], size.arm, size.fore)
          return [sub(middle, shoulder), sub(end, middle)]
        },
        palm: (s) => (s > 0 ? add(mul(across, cos(bent)), mul(Y, sin(bent))) : [0, -1, 0]),
        point: (s) => (s > 0 ? undefined : [0.55, -0.1, 0.8]),
        foot: (s) => plant(s, [0.42, 0, s * 0.33], { out: 26 }),
        knee: (s) => [1, 0.6, s * 0.5],
        gear: (k) => [...bench([-0.06, 0, 0], { across: true, length: 1 }), ...dumbbell(k.hands[1], k.hold[1].axis, { kg: 9, size: 0.85 })],
      }
    },
  },
  'preacher-curl': {
    kind: 'lift',
    yaw: 30,
    main: elbowFlexors,
    help: [],
    touch: {
      ...standing,
      hips: 'preacher bench',
      'upper arm L': 'preacher bench',
      'upper arm R': 'preacher bench',
      'hand L': 'barbell',
      'hand R': 'barbell',
    },
    pose(t) {
      const slope = 45 // of the pad, and so of the upper arms on it
      const bent = mix(14, 124, t)
      return {
        pel: [0, 0.5 + 0.116, 0],
        p: 7,
        head: 12,
        blade: 12,
        ...arm(slope, bent, 0.04),
        palm: () => palmUp(slope + bent),
        axis: () => Z,
        foot: (s) => plant(s, [0.42, 0, s * 0.2], { out: 12 }),
        knee: (s) => [1, 1, s * 0.3],
        gear: (k) => [...preacherBench(add(k.sh(1), [0, 0, -k.sh(1)[2]]), slope), ...barIn(k)],
      }
    },
  },
  'band-curl': {
    kind: 'lift',
    yaw: 38,
    main: elbowFlexors,
    help: [],
    touch: { ...standing, 'hand L': 'handle', 'hand R': 'handle' },
    pose(t) {
      const bent = mix(10, 130, t)
      return {
        ...upright(),
        ...arm(5, bent, 0.12, mix(0.12, 0.08, t)),
        palm: () => palmUp(5 + bent),
        axis: () => Z,
        gear: (k) => {
          // it runs under both feet, a handle at each end
          const [left, right] = sides.map((s, i) => {
            const under: V[] = [
              [0.05, 0.02, s * 0.188],
              [0.05, 0.003, s * 0.172],
            ]
            const { gear, eye } = handle(k.hands[i], Z, under[0])
            return { gear, points: [eye, ...under] }
          })
          return [...left.gear, ...right.gear, band([...left.points, ...right.points.reverse()], 1.45, { across: X })]
        },
      }
    },
  },
  'reverse-curl': {
    kind: 'lift',
    yaw: 38,
    main: ['Brachioradialis', 'Extensor carpi radialis', 'Extensor digitorum', 'Extensor carpi ulnaris'],
    help: elbowFlexors,
    touch: { ...standing, 'hand L': 'barbell', 'hand R': 'barbell' },
    pose(t) {
      const bent = mix(10, 122, t)
      return { ...upright(), ...arm(8, bent, 0.08), palm: () => palmDown(8 + bent), axis: () => Z, gear: barIn }
    },
  },
}
