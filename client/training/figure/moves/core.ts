import { cableStation, dumbbell, dumbbellSize, pullUpBar, rope, step } from '../gear.ts'
import { place, shoeOf } from '../skeleton.ts'
import { plant, wristUp } from '../stance.ts'
import { type Pose, type Move, type Side, type Skeleton, sides } from '../types.ts'
import { type V, X, Z, add, clamp, cos, cross, front, lean, mix, mul, norm, reject, sin, smooth, sub, sum, table } from '../vec.ts'

/** From the hip joints to the spine at height y over them, the trunk leaning by p and curled by `bend`: to keep the chest where it is. */
export function spineTo(p: number, bend: number, y: number, from = 0.04): V {
  let c = mul(lean(p), -0.12)
  for (let v = -0.12; v < y - 0.001; v += 0.02) c = add(c, mul(lean(p + bend * smooth((v - from) / 0.3)), 0.02))
  return c
}

/** Arms down beside the lying body, the palms on the floor. */
const besideOnFloor = (x: number): Pick<Pose, 'grip' | 'palm' | 'point' | 'hand' | 'elbow'> => ({
  grip: 'flat',
  palm: () => [0, -1, 0],
  point: (s) => [1, 0, s * 0.05],
  hand: (s) => [x, wristUp, s * 0.27],
  elbow: (s) => [0, 0.25, s],
})

/** Fingertips at the temples, the elbows wide: they hold nothing and pull nothing. */
function atTemples(headLean: number, ahead: number): Pick<Pose, 'grip' | 'palm' | 'point' | 'hand' | 'elbow'> {
  const [f, u] = [front(headLean), lean(headLean)]
  const point = (s: Side) => norm(sum(mul(f, -0.15), mul(u, 0.6), [0, 0, -s * 0.75]))
  return {
    grip: 'flat',
    palm: (s) => sum(mul(u, -0.5), mul(f, -0.5), [0, 0, -s * 0.6]),
    point,
    hand: (s, k) => sub(place(k, s, ['D', 0.02, 0.04, 0.092]), mul(point(s), 0.166)),
    elbow: (s) => add(mul(f, ahead), [0, 0, s]),
  }
}

/** On the back with the lower back pressed to the floor, as it should be in all of these: the pelvis tipped back a little. */
const pressed = { pel: [0, 0.1435, 0] as V, p: -101, bend: 16, head: -92, nod: -0.02 }

const feetFlat = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' } as const

/**
 * The way of a sit-up: the shoulders come first, then the back piece by piece, at last the hips roll up on the seat. The
 * spine is curled all the way as the lower back lets go of the floor: there the roll itself carries the weight over the
 * seat, a good centimetre of the way.
 */
function sitUp(t: number) {
  const chest = table([-84.5, -67, -50, -37, -29, -20, -11, -4, 2, 6, 8], t)
  const bend = table([14, 34, 51, 66, 75, 73, 68, 60, 50, 41, 34], t)
  return {
    p: chest - bend,
    bend,
    from: mix(0.1, 0.05, clamp(t / 0.4)) - 0.065 * smooth((t - 0.3) / 0.2),
    pel: [table([0, 0, 0, 0, 0, 0.02, 0.045, 0.07, 0.095, 0.115, 0.13], t), table([0.1403, 0.1402, 0.1402, 0.1393, 0.1355], t), 0] as V,
    head: chest + mix(-7.5, 45, smooth(t * 3)) - 20 * smooth(t * 2 - 1),
    nod: mix(-0.02, 0.03, smooth(t * 4)),
    blade: 14 * smooth(t * 4),
    foot: (s: Side) => plant(s, [0.71, 0, s * 0.12], { out: 5 }),
    knee: (s: Side): V => [0, 1, s * 0.08],
  }
}

/** Hanging from the bar at arm's length, the shoulders pulled down and at x: back by as much as the legs come ahead, for nobody swings. */
const barAt = 2.24
/** The picture from the toes to the hands on the bar, not to the feet of the stand. */
const hangFrame = { at: [0.14, 1.19, 0] as V, size: 2.45 }
function hanging(p: number, bend: number, x: number): Pick<Pose, 'pel' | 'p' | 'bend' | 'head' | 'drop' | 'palm' | 'axis' | 'hand' | 'elbow'> {
  const shoulder: V = [x, barAt - 0.02 - Math.sqrt(0.62 ** 2 - x * x), 0]
  return {
    pel: sub(shoulder, spineTo(p, bend, 0.488)),
    p,
    bend,
    head: (p + bend) * 0.6,
    drop: 0.02,
    palm: () => X,
    axis: () => Z,
    hand: (s) => [0, barAt, s * 0.25],
    elbow: (s) => [-0.5, -0.3, s],
  }
}

/** The heavy dumbbells that hold the feet down: each foot under a handle, between the heads. */
const hook = { size: 1.45, r: dumbbellSize.r * 1.45 }
const over = (s: Side) => (s > 0 ? 'right dumbbell' : 'left dumbbell')

/** Two sturdy blocks to push up from, their top at `top`. */
export const blocks = (top: number, z: number) => sides.flatMap((s) => step([0.02, 0, s * z], top, [0.13, 0.055], s > 0 ? 'right block' : 'left block'))

export const core: Record<string, Move> = {
  crunch: {
    kind: 'lift',
    yaw: 24,
    pitch: 16,
    main: ['abs', 'obliques'],
    help: [],
    touch: { hips: 'floor', 'low back': 'floor', ...feetFlat, head: [['floor', 0, 0]], 'upper back': [['floor', 0, 0.4]] },
    pose(t) {
      const bend = mix(14, 46, t)
      const head = mix(-92, -44, t)
      return {
        pel: [0, 0.1435, 0],
        p: -98.5,
        bend,
        from: 0.13,
        head,
        nod: mix(-0.012, 0.022, t),
        ...atTemples(head, mix(0.05, 0.3, t)),
        foot: (s) => plant(s, [0.5, 0, s * 0.13], { out: 4 }),
        knee: (s) => [0, 1, s * 0.06],
        gear: () => [],
      }
    },
  },
  'sit-up': {
    kind: 'lift',
    swing: [[0.3, 0.42]],
    yaw: 24,
    pitch: 14,
    main: ['abs', 'obliques'],
    help: [],
    touch: { hips: 'floor', ...feetFlat, head: [['floor', 0, 0]], 'upper back': [['floor', 0, 0]] },
    pose(t) {
      // the arms reach ahead, past the knees: they balance, they don't swing
      const reach = table([66, 72, 77, 84, 90, 92, 92], t)
      return {
        ...sitUp(t),
        grip: 'flat',
        palm: (s) => [0, 0, -s],
        arm: (s) => [add(lean(reach + 5), [0, 0, s * 0.06]), add(lean(reach - 5), [0, 0, -s * 0.02])],
        gear: () => [],
      }
    },
  },
  'weighted-sit-up': {
    kind: 'lift',
    // with a weight on the chest the feet would come up before the hips let go of the floor
    held: 'the heavy dumbbells over the feet',
    yaw: 24,
    pitch: 14,
    main: ['abs', 'obliques'],
    help: [],
    touch: {
      hips: 'floor',
      ...feetFlat,
      head: [['floor', 0, 0]],
      'upper back': [['floor', 0, 0]],
      'hand L': 'dumbbell',
      'hand R': 'dumbbell',
      chest: 'dumbbell',
    },
    pose(t) {
      // the dumbbell lies across the chest, a palm on each end
      const middle = (k: Skeleton) => k.B(0.183, 0.39, 0)
      const point = (k: Skeleton) => norm(add(mul(k.spine(0.4).u, 0.8), mul(k.spine(0.4).f, 0.45)))
      return {
        ...sitUp(t),
        foot: (s) => plant(s, [0.62, 0, s * 0.2]),
        grip: 'flat',
        fingers: [18, 25, 20],
        palm: (s) => [0, 0, -s],
        point: (_, k) => point(k),
        hand: (s, k) => sum(middle(k), [0, 0, s * (0.157 + 0.019)], mul(point(k), -0.055)),
        elbow: (s, k) => sum(mul(k.spine(0.4).u, -1), [0, 0, s * 0.7]),
        gear: (k) => [
          ...dumbbell(middle(k), Z, { kg: 5 }),
          ...sides.flatMap((s) => dumbbell([0.62 + 0.067, hook.r, s * 0.2], Z, { kg: 30, size: hook.size, part: over(s) })),
        ],
      }
    },
  },
  'reverse-crunch': {
    kind: 'lift',
    yaw: 24,
    pitch: 14,
    main: ['abs', 'obliques'],
    help: [],
    touch: { 'upper back': 'floor', head: 'floor', hips: [['floor', 0, 0]], 'hand L': 'floor', 'hand R': 'floor' },
    pose(t) {
      const bend = mix(10, 50, t)
      const p = -88 - bend
      const thigh = mix(-2, -66, t)
      return {
        // the chest stays where it is; the pelvis rolls up off the floor
        pel: add([0, 0.1325, 0], sub(spineTo(-98, 10, 0.488), spineTo(p, bend, 0.488))),
        p,
        bend,
        head: -92,
        nod: -0.01,
        ...besideOnFloor(0.02),
        leg: (s) => [add(lean(thigh), [0, 0, s * 0.05]), add(lean(thigh + mix(92, 108, t)), [0, 0, -s * 0.03])],
        flex: 20,
        gear: () => [],
      }
    },
  },
  'lying-leg-raise': {
    kind: 'lift',
    yaw: 24,
    pitch: 14,
    main: ['abs', 'obliques'],
    help: [],
    touch: { hips: [['floor', 0, 0.3]], 'low back': 'floor', 'upper back': 'floor', head: 'floor', 'hand L': 'floor', 'hand R': 'floor' },
    pose(t) {
      const leg = mix(83, 3, t)
      return {
        ...pressed,
        ...besideOnFloor(0.02),
        leg: (s) => [add(lean(leg), [0, 0, -s * 0.045]), add(lean(leg + 2), [0, 0, -s * 0.045])],
        flex: 38,
        gear: () => [],
      }
    },
  },
  'mountain-climber': {
    kind: 'loop',
    seconds: 1.8,
    yaw: 32,
    pitch: 10,
    main: ['abs', 'obliques'],
    help: ['Deltoid, front'],
    touch: { 'hand L': 'floor', 'hand R': 'floor', 'ball L': [['floor', 0, 0.5]], 'ball R': [['floor', 0.5, 1]] },
    pose(t) {
      // the right knee in and out, then the left one; the hips stay level with the shoulders
      const drive = (s: Side) => Math.max(0, sin(360 * (s > 0 ? t : t - 0.5))) ** 2.6
      const p = 86
      const pel: V = [-0.488, 0.543, 0]
      return {
        pel,
        p,
        head: p - 4,
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: (s) => [1, 0, s * 0.05],
        hand: (s) => [-0.02, wristUp, s * 0.2],
        elbow: (s) => [-1, 0, s * 0.5],
        foot(s) {
          const w = drive(s)
          const lift = mix(78, 146, w)
          const ankle: V = [mix(-1.24, -0.62, w), mix(0.1475, 0.206, w) + 0.03 * sin(180 * w), s * mix(0.09, 0.11, w)]
          return { ankle, ...shoeOf([cos(lift), -sin(lift), 0], [-sin(lift), -cos(lift), 0], 78 * clamp(1 - 2 * w)) }
        },
        knee: (s) => [1, -1, s * 0.12],
        gear: () => [],
      }
    },
  },
  'cable-crunch': {
    kind: 'lift',
    yaw: 24,
    main: ['abs', 'obliques'],
    help: [],
    held: 'the cable',
    touch: { 'knee L': 'floor', 'knee R': 'floor', 'toes L': 'floor', 'toes R': 'floor', 'hand L': 'handle', 'hand R': 'handle' },
    pose(t) {
      const from: V = [0.8, 2.05, 0]
      const pel: V = [-0.15, 0.462, 0]
      // the head goes with the ribs, and the hands stay beside it: the rope hangs from them on the line to the pulley
      const curl = (t: number) => {
        const [p, bend] = [mix(18, 31, t), mix(4, 57, t)]
        const head = p + bend + mix(2, 6, t)
        const held = sum(pel, spineTo(p, bend, 0.585), mul(lean(head), 0.13), mul(front(head), 0.05))
        return { p, bend, head, held, eye: add(held, mul(norm(sub(from, held)), 0.42)) }
      }
      const { p, bend, head, held, eye } = curl(t)
      const beside = (s: Side): V => add(held, [0, 0, s * 0.128])
      const along = (s: Side) => norm(sub(eye, beside(s)))
      // the forearms come from outside and below, so the fists stand across the rope, thumbs at its ends
      const point = (s: Side) => norm(reject([-0.25 - 1.5 * t * t, 0.2, -s], along(s)))
      return {
        pel,
        p,
        bend,
        head,
        palm: (s) => mul(cross(along(s), point(s)), -s),
        axis: along,
        point,
        hand: beside,
        elbow: (s) => sum(mul(lean(head), -0.6 * (1 - t)), mul(front(head), 0.5 * (1 - 0.6 * t)), [0, 0, s * mix(1.3, 2.2, t)]),
        leg: (s) => [sub([0, 0.061, s * 0.12], [pel[0], pel[1], s * 0.088]), [-1, -0.03, 0]],
        flex: 60,
        gear: (k) => [
          ...rope(
            eye,
            sides.map((s) => k.hold[s]),
          ),
          ...cableStation(from, eye, curl(0).eye),
        ],
      }
    },
  },
  'hanging-knee-raise': {
    kind: 'lift',
    yaw: 32,
    frame: hangFrame,
    held: 'the bar',
    main: ['abs', 'obliques'],
    help: [],
    touch: { 'hand L': 'pull-up bar', 'hand R': 'pull-up bar' },
    pose(t) {
      const thigh = mix(178, 18, t)
      return {
        ...hanging(mix(2, -44, t * t), mix(0, 40, t * t), table([0.014, -0.055, -0.1, -0.117, -0.119], t)),
        leg: (s) => [add(lean(thigh), [0, 0, -s * 0.02]), add(lean(thigh + mix(6, 125, smooth(t * 1.1))), [0, 0, -s * 0.03])],
        flex: 30,
        gear: () => pullUpBar([0, barAt, 0], 0.75),
      }
    },
  },
  'hanging-leg-raise': {
    kind: 'lift',
    yaw: 32,
    frame: hangFrame,
    held: 'the bar',
    main: ['abs', 'obliques'],
    help: [],
    touch: { 'hand L': 'pull-up bar', 'hand R': 'pull-up bar' },
    pose(t) {
      const thigh = mix(178, 78, t)
      return {
        ...hanging(mix(2, -36, t), mix(0, 24, t), table([0.014, -0.064, -0.131, -0.181, -0.207], t)),
        leg: (s) => [add(lean(thigh), [0, 0, -s * 0.045]), add(lean(thigh + 5), [0, 0, -s * 0.045])],
        flex: 42,
        gear: () => pullUpBar([0, barAt, 0], 0.75),
      }
    },
  },
  'tuck-l-sit': {
    kind: 'hold',
    yaw: 48,
    through: true, // the thighs hide the belly
    main: ['abs'],
    help: [],
    touch: { 'hand L': 'left block', 'hand R': 'right block' },
    pose(t) {
      const top = 0.2
      return {
        pel: [-0.06, top + 0.116, 0],
        p: -6,
        bend: 22,
        head: 10,
        drop: 0.03,
        breath: t,
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: (s) => [1, 0, s * 0.15],
        hand: (s) => [0.02, top + wristUp, s * 0.235],
        elbow: (s) => [-1, 0, s * 0.4],
        leg: (s) => [add(lean(41), [0, 0, -s * 0.04]), add(lean(188), [0, 0, -s * 0.03])],
        flex: 5,
        gear: () => blocks(top, 0.235),
      }
    },
  },
  'l-sit': {
    kind: 'hold',
    yaw: 32,
    main: ['abs'],
    help: [],
    touch: { 'hand L': 'left block', 'hand R': 'right block' },
    pose(t) {
      const top = 0.2
      return {
        pel: [-0.09, top + 0.108, 0],
        p: 4,
        bend: 4,
        head: 4,
        drop: 0.03,
        breath: t,
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: (s) => [1, 0, s * 0.15],
        hand: (s) => [0.02, top + wristUp, s * 0.235],
        elbow: (s) => [-1, 0, s * 0.4],
        leg: (s) => [add(lean(88), [0, 0, -s * 0.045]), add(lean(88), [0, 0, -s * 0.045])],
        flex: 45,
        gear: () => blocks(top, 0.235),
      }
    },
  },
}
