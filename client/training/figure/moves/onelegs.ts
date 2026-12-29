// Squats on one leg: held on to a post, with the free leg folded behind (shrimp) or passed behind the other calf (dragon).
import { disc, rod, step } from '../gear.ts'
import { shoeOf, size } from '../skeleton.ts'
import { plant } from '../stance.ts'
import type { Foot, Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { type V, Y, add, cos, mix, mul, norm, reach, sin, sub, sum, table } from '../vec.ts'

const works = { main: ['quads', 'glutes'], one: 1 } satisfies Partial<Move>
const onRight: Move['touch'] = { 'ball R': 'floor', 'heel R': 'floor' }
/** Where the right foot stands. */
const stand: V = [0, 0, 0.05]

/** A post bolted to the floor at x and z, to hold on to. */
const post = (x: number, z: number): Gear[] => [
  rod('post', [x, 0.01, z], [x, 1.75, z], 0.022),
  disc('post', [x, 0.006, z], Y, 0.12, 0.006, 'metal'),
  ...[45, 135, 225, 315].map((turn) => disc('post', [x + 0.088 * cos(turn), 0.018, z + 0.088 * sin(turn)], Y, 0.014, 0.008, 'plate')),
]
/** Both hands round the post, this side's above the other. */
function onPost(x: number, z: number, y: number, upper: Side): Pick<Pose, 'grip' | 'rad' | 'palm' | 'axis' | 'point' | 'hand' | 'elbow'> {
  const hand = (s: Side): V => [x, y + s * upper * 0.055, z]
  const elbow = (s: Side): V => [0, -1, s * 0.8]
  // on in line with the forearm, but nearer to level, so the fist closes square round it
  const point = (s: Side, k: Skeleton): V => {
    const { middle, end } = reach(k.sh(s), hand(s), elbow(s), size.arm, size.fore + size.palm)
    const [ahead, up, aside] = sub(end, middle)
    return norm([ahead, up * 0.42, aside])
  }
  return {
    grip: 'bar',
    rad: 0.022,
    palm: (s, k) => {
      const [ahead, , aside] = point(s, k)
      return norm([s * aside, 0, -s * ahead])
    },
    axis: () => Y,
    hand,
    elbow,
    point,
  }
}

/** An arm stretched out ahead, so many degrees up from hanging. */
const ahead = (s: Side, up: number): [V, V] => [
  [sin(up), -cos(up), s * 0.05],
  [sin(up + 5), -cos(up + 5), -s * 0.05],
]

/** The free leg by the directions of its thigh and shin: where its ankle is, and the way its knee points. */
function folded(k: Skeleton, thigh: V, shin: V) {
  const hip = add(k.o.pel, mul(k.R([0, 0, -1]), size.hip))
  const [a, b] = [norm(thigh), norm(shin)]
  return { ankle: sum(hip, mul(a, size.thigh), mul(b, size.shin)), knee: sub(a, b) }
}

/** A foot whose toes point so many degrees down from straight ahead, the toes themselves bent up by `curl`. */
const tipped = (ankle: V, down: number, curl: number): Foot => ({ ankle, ...shoeOf([cos(down), -sin(down), 0], [-sin(down), -cos(down), 0], curl) })

/** A shrimp squat, its free leg's thigh `back` degrees from hanging and the shin going back `up` degrees from level. */
function shrimp(t: number, { back, up }: { back: number; up: number }): Pose & { ankle: (k: Skeleton) => V } {
  const arms = mix(80, 92, t)
  const free = (k: Skeleton) => folded(k, [-sin(back), -cos(back), 0], [-cos(up), sin(up), 0])
  const p = table([5, 19, 31, 40, 45], t)
  return {
    pel: [table([0.005, -0.055, -0.11, -0.153, -0.172], t), mix(0.92, 0.457, t), 0.04],
    p,
    bend: mix(0, 8, t),
    head: p * 0.45,
    grip: 'flat',
    palm: (s) => [0, -1, -s * 0.4],
    arm: (s) => ahead(s, arms),
    elbow: (s) => [0, -1, s],
    ankle: (k) => free(k).ankle,
    foot: (s, k) => (s > 0 ? plant(s, stand, { out: 5 }) : { ankle: free(k).ankle, point: 40 }),
    knee: (s, k) => (s > 0 ? [1, 0.6, 0.02] : free(k).knee),
    gear: () => [],
  }
}

/**
 * A dragon squat: the free foot goes round the standing one, `round` degrees from straight behind it towards its outer
 * side; the hips turn with it, and tip to the free side, so that its thigh goes by under the other and behind the calf.
 * `top` is what it stands on, `deep` how high over that the hips end, `low` the free ankle, and `away` how far off, `to` that
 * many degrees round; the trunk leans ahead by `lean` and turns back against the hips by `twist`.
 */
function dragon(t: number, { top = 0, low = 0.15, deep = 0.375, away = 0.625, to = 108, lean = 30, twist = -18 } = {}): Pose {
  const round = table([-6, 22, 54, 88, to], t)
  const far = table([0.43, 0.44, mix(0.43, away, 0.25), mix(0.43, away, 0.65), away], t)
  const ankle: V = [-far * cos(round), top + table([0.33, mix(0.33, low, 0.5), mix(0.33, low, 0.82), mix(0.33, low, 0.98), low], t), 0.05 + far * sin(round)]
  const p = mix(4, lean, table([0, 0.46, 0.85, 1, 1], t))
  const height = (share: number) => top + mix(0.92, deep, share)
  return {
    pel: [
      table([0.005, -0.065, -0.12, -0.17, -0.19], t),
      table([height(0), height(0.22), height(0.47), height(0.75), height(1)], t),
      table([0.04, 0.03, 0.012, -0.012, -0.028], t),
    ],
    p,
    turn: table([0, 7, 15, 22, 26], t),
    roll: table([0, -8, -14, -18, -20], t),
    side: mix(0, 18, t),
    twist: mix(0, twist, t),
    bend: mix(0, 18, t),
    head: p * 0.4,
    look: mix(0, twist, t),
    tilt: mix(0, 18, t),
    grip: 'flat',
    palm: () => [0.1, -1, 0],
    // the arms wide, for balance
    arm: (s) => [
      [0.35, mix(-0.35, 0.05, t), s],
      [0.45, mix(-0.3, 0.05, t), s],
    ],
    elbow: () => [-0.5, -1, 0],
    foot: (s) => (s > 0 ? plant(s, add(stand, [0, top, 0]), { out: 8 }) : { ankle, point: mix(35, 20, t) }),
    knee: (s) => (s > 0 ? [1, 0.6, 0.08] : [table([0.87, 0.95, 1, 0.8, 0.6], t), table([-0.66, -0.4, -0.1, 0.3, 0.5], t), 0]),
    gear: () => [],
  }
}

export const oneLegs: Record<string, Move> = {
  'assisted-pistol-squat': {
    kind: 'rep',
    yaw: 32,
    ...works,
    help: ['abs', 'obliques'],
    held: 'the post in its hands',
    touch: { ...onRight, 'hand L': 'post', 'hand R': 'post' },
    pose(t) {
      const raised = mix(34, 90, t)
      const p = mix(2, 22, t)
      return {
        ...onPost(0.495, 0.06, 1.12, 1),
        pel: [table([0, -0.09, -0.165, -0.212, -0.23], t), mix(0.92, 0.37, t), 0.042],
        p,
        bend: mix(0, 16, t),
        head: p * 0.5,
        foot: (s, k) =>
          s > 0 ? plant(s, stand, { out: 8 }) : { ankle: sum(k.o.pel, [0, 0, -0.088], mul(norm([sin(raised), -cos(raised), -0.09]), 0.856)), point: 8 },
        knee: (s) => (s > 0 ? [1, 0.75, 0.04] : [0, 1, 0]),
        gear: () => post(0.495, 0.06),
      }
    },
  },
  'beginner-shrimp-squat': {
    kind: 'rep',
    yaw: 20,
    ...works,
    help: [],
    touch: {
      ...onRight,
      'knee L': [['floor', 1, 1]],
      'toes L': [['floor', 1, 1]],
    },
    pose(t) {
      const { ankle, ...body } = shrimp(t, { back: mix(4, 24.5, t), up: mix(-20, 12, t) })
      // the toes are tucked under for the floor
      return { ...body, foot: (s, k) => (s > 0 ? body.foot!(s, k) : tipped(ankle(k), mix(120, 75, t), mix(15, 75, t))) }
    },
  },
  'intermediate-shrimp-squat': {
    kind: 'rep',
    yaw: 20,
    ...works,
    help: [],
    touch: { ...onRight, 'knee L': [['floor', 1, 1]] },
    pose: (t) => shrimp(t, { back: mix(4, 24.5, t), up: mix(-15, 38, t) }),
  },
  'shrimp-squat': {
    kind: 'rep',
    yaw: -20, // half from behind, to see the hand that holds the foot
    ...works,
    help: [],
    touch: { ...onRight, 'knee L': [['floor', 1, 1]], 'hand L': 'ball L' },
    pose(t) {
      // the thigh goes back only as far as the floor asks, the heel stays near the seat: in the arm's reach
      const back = mix(2, 24.5, t ** 2)
      const { ankle, ...body } = shrimp(t, { back, up: back + mix(56, 60, t) })
      const arms = mix(80, 92, t)
      const down = mix(190, 215, t)
      const [toes, sole]: [V, V] = [
        [cos(down), -sin(down), 0],
        [-sin(down), -cos(down), 0],
      ]
      return {
        ...body,
        p: table([4, 12, 20, 28, 36], t),
        pel: [body.pel[0] + 0.004 * t, body.pel[1], 0.04],
        twist: table([-14, -23, -30, -34, -35], t),
        look: 0,
        blade: (s) => (s > 0 ? 0 : -6),
        arm: undefined,
        // the left hand holds the foot behind: its palm on the outer edge, the fingers hooked over the instep; the right reaches ahead
        hand: (s, k) =>
          s > 0 ? add(k.sh(1), mul(norm([sin(arms), -cos(arms), 0.02]), 0.546)) : sum(ankle(k), mul(toes, 0.068), mul(sole, 0.092), [0, 0, -0.055]),
        point: (s) => (s > 0 ? undefined : mul(sole, -1)),
        fingers: (s) => (s > 0 ? [0, 5, 5] : [75, 30, 15]),
        thumb: (s) => (s > 0 ? 0 : 0.6),
        palm: (s) => (s > 0 ? [0, -1, -0.4] : [0, 0, 1]),
        elbow: (s) => (s > 0 ? [0, -1, 1] : [-0.5, 0.2, -1]),
        foot: (s, k) => (s > 0 ? body.foot!(s, k) : tipped(ankle(k), down, 0)),
      }
    },
  },
  'assisted-dragon-squat': {
    kind: 'rep',
    yaw: 58,
    ...works,
    help: ['abs', 'obliques'],
    held: 'the post in its hands',
    touch: { ...onRight, 'hand L': 'post', 'hand R': 'post' },
    pose: (t) => ({ ...dragon(t, { deep: 0.4, lean: 24, twist: -32 }), arm: undefined, ...onPost(0.5, 0, 1.12, -1), gear: () => post(0.5, 0) }),
  },
  'elevated-dragon-squat': {
    kind: 'rep',
    yaw: 82,
    ...works,
    help: ['abs', 'obliques'],
    touch: { 'ball R': 'box', 'heel R': 'box' },
    // near the box's corner, so that the free leg may hang beside it
    pose: (t) => ({ ...dragon(t, { top: 0.4, low: -0.05, away: 0.55, to: 98 }), gear: () => step([0.14, 0, -0.1], 0.4, [0.25, 0.25], 'box') }),
  },
  'dragon-squat': {
    kind: 'rep',
    yaw: 82,
    ...works,
    help: ['abs', 'obliques'],
    touch: onRight,
    pose: (t) => dragon(t),
  },
}
