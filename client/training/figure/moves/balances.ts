// Handstands on the way to balancing free, and their push-ups. Upside down the figure faces back (-x), the fingers point
// ahead: whoever falls over does so ahead, and the head comes down ahead of the hands.
import { box, wall } from '../gear.ts'
import { shoeOf, solve } from '../skeleton.ts'
import { wristUp } from '../stance.ts'
import type { Foot, Move, Pose, Side } from '../types.ts'
import { D, type V, Y, add, cos, front, lean, len, mix, mul, sin, smooth, sub } from '../vec.ts'

const deltoids = ['Deltoid, front', 'Deltoid, side']
const onHands: Move['touch'] = { 'hand L': 'floor', 'hand R': 'floor' }

/** Straight arms and legs: from the shoulder to the wrist, and from the hip to the ankle. */
const [armLong, legLong] = [0.546, 0.857]

/** Flat hands, the wrists at x and y, so far from the middle, the fingers spread and a little out. */
const palms = (x: number, y = wristUp, z = 0.2) =>
  ({
    grip: 'flat',
    palm: () => mul(Y, -1),
    point: (s: Side): V => [1, 0, s * 0.12],
    hand: (s: Side): V => [x, y, s * z],
    splay: 1.5,
  }) satisfies Partial<Pose>

/** The pose with its shoulder joints over this place: the shoulders are what the arms hold, the hips follow. */
function over([x, y]: [number, number], pose: Omit<Pose, 'pel'>): Pose {
  const placed: Pose = { ...pose, pel: add([x, y, 0], mul(lean(pose.p), -0.55)) }
  for (let i = 0; i < 3; i++) {
    const at = solve(placed).sh(1)
    placed.pel = add(placed.pel, [x - at[0], y - at[1], 0])
  }
  return placed
}
/** As high over the wrists as straight arms hold the shoulders, `ahead` of the wrists. */
const straight = (ahead: number, z = 0.2) => wristUp + Math.sqrt(armLong ** 2 - ahead ** 2 - (z - 0.16) ** 2)
/** 0…1 while t goes from `from` to `to`, softly. */
const during = (t: number, from: number, to: number) => smooth((t - from) / (to - from))
/** A foot whose toes point `tip` degrees down from straight ahead (90: straight down, 270: straight up), bent up by `curl`. */
const shoe = (tip: number, curl = 0) => shoeOf([cos(tip), -sin(tip), 0], [-sin(tip), -cos(tip), 0], curl)

// ---------- free ----------

/** The balance on straight arms: the weight over the middle of the hands. */
const balance = { ahead: 0.012, p: 183, legs: 2, head: 176 }
/** The free push-up's lowest point: the head on the floor ahead of the hands, the shoulders ahead of them, the legs behind. */
const touched = { ahead: 0.19, high: 0.3, p: 166, legs: -14, head: 172 }

function free(t: number): Pose {
  const ahead = mix(balance.ahead, touched.ahead, t)
  const legs = mix(balance.legs, touched.legs, t)
  return over([ahead, mix(straight(balance.ahead), touched.high, t)], {
    ...palms(0),
    p: mix(balance.p, touched.p, t),
    head: mix(balance.head, touched.head, t),
    blade: 3,
    drop: mix(-0.03, 0, t),
    elbow: (s) => [-1, 0.2, s * 0.6],
    leg: (s) => [add(lean(legs), [0, 0, -s * 0.05]), add(lean(legs), [0, 0, -s * 0.05])],
    flex: 58,
    gear: () => [],
  })
}

// ---------- kicked up at a wall, which is ahead of the hands ----------

const wallAt = 0.32
const heelsAt = wallAt - 0.09
/** The start: each foot's ball on the floor behind the hands, the heel up; the right leg swings, the left one pushes off. */
const start = (s: Side) => ({ x: s > 0 ? -1.02 : -0.76, tip: s > 0 ? 55 : 48 })
/** A direction and a length from the hips, as an angle from upright over the front of a body upside down. */
const round = (v: V) => ({ angle: (Math.atan2(-v[0], v[1]) * 180) / Math.PI, long: len(v) })

/** A length, but no more than `most`, which it nears slowly from `soft` below it on. */
const upTo = (long: number, most: number, soft: number) => (long < most - soft ? long : most - soft * Math.exp((most - soft - long) / soft))
/** A leg `go` of its way round the hips from the floor (0) to the wall (1). */
function legOf(s: Side, pel: V, go: number): { foot: Foot; knee: V } {
  const { x, tip } = start(s)
  const onFloor = sub([x, 0.013, 0], shoe(tip).ball)
  const onWall: V = [heelsAt, pel[1] + Math.sqrt(legLong ** 2 - (heelsAt - pel[0]) ** 2), 0]
  const [a, b] = [round(sub(onFloor, pel)), round(sub(onWall, pel))]
  const angle = mix(a.angle, b.angle, go)
  // as it pushes off, the front leg goes on straightening for a while
  const ankle = add(pel, mul(lean(-angle), mix(upTo(a.long, legLong, s > 0 ? 0.008 : 0.05), b.long, go)))
  return {
    foot: { ankle: add(ankle, [0, 0, s * 0.08]), ...shoe(mix(tip, 200, go), tip * (1 - go) ** 4) },
    knee: sub([0, 0, s * 0.1], front(-angle)),
  }
}

/** From the lunge with the hands on the floor (0) up until the heels touch the wall (1). */
function kick(t: number): Pose {
  const up = during(t, 0.1, 0.9)
  const ahead = mix(-0.13, balance.ahead, during(t, 0, 0.7))
  const off = (s: Side) => (s > 0 ? during(t, 0.05, 0.86) : during(t, 0.24, 1))
  return over([ahead, straight(ahead)], {
    ...palms(0),
    p: mix(124, 183, up),
    head: mix(140, 176, up),
    blade: 3,
    drop: -0.03 * up,
    elbow: (s) => [-1, 0.2, s * 0.6],
    foot: (s, k) => legOf(s, k.o.pel, off(s)).foot,
    knee: (s, k) => legOf(s, k.o.pel, off(s)).knee,
    gear: () => wall(wallAt, -1, { height: 2.15, width: 0.68, z: -0.21 }),
  })
}

// ---------- the front to a wall, whose face is at x = 0 ----------

/** How far the ankle is from the wall with only the toes' ends on it, the toes pointing `tip` degrees down from ahead. */
const toesOnWall = (tip: number) => 0.009 - shoe(tip).toe[0]
/** The hips' lean and the legs' in one line from the shoulders to the feet, so far from the wall: its angle from upright. */
const lineTo = (shoulders: number, ankle: number) => Math.asin((shoulders - ankle) / 1.42) / D

/** The ankle's height with the leg straight up from the hips, so far from the wall. */
const legUp = (pel: V, ankle: number) => pel[1] + Math.sqrt(legLong ** 2 - (pel[0] - ankle) ** 2)

/** Hands this far from the wall. */
const near = 0.2
/** From the toes on the wall (0) to both feet off it, the weight over the hands (1): the right foot comes off first. */
function toePull(t: number): Pose {
  const shift = during(t, 0, 1)
  const ahead = mix(0.004, 0.022, shift)
  const tip = 234
  const resting = lineTo(near + ahead, toesOnWall(tip))
  return over([near + ahead, straight(ahead)], {
    ...palms(near),
    p: mix(180 - resting, 183, shift),
    head: mix(170, 175, shift),
    blade: 3,
    drop: -0.03,
    elbow: (s) => [-1, 0.2, s * 0.6],
    foot: (s, k): Foot => {
      const off = s > 0 ? during(t, 0.3, 0.9) : during(t, 0.45, 1)
      const ankle = toesOnWall(tip) + 0.12 * off
      return { ankle: [ankle, legUp(k.o.pel, ankle), s * 0.07], ...shoe(tip) }
    },
    knee: () => [-1, 0, 0],
    gear: () => wall(0, 1, { height: 2.2, width: 0.75, z: -0.2 }),
  })
}

/** The blocks under the hands: how high, and how far the wrists are from the wall and from the middle. */
const block = { top: 0.31, wrists: 0.25, apart: 0.26 }
function deep(t: number): Pose {
  const x = block.wrists + mix(0.01, 0.145, t)
  const y = block.top + mix(straight(0.01, block.apart), wristUp + 0.045, t)
  const tip = mix(232, 227, t)
  const p = 180 - lineTo(x, toesOnWall(tip))
  return over([x, y], {
    ...palms(block.wrists, block.top + wristUp, block.apart),
    p,
    head: p - 6,
    blade: 3,
    drop: mix(-0.03, 0, t),
    elbow: (s) => [-1, 0.2, s * 0.35],
    foot: (s, k): Foot => {
      const ankle = toesOnWall(tip)
      return { ankle: [ankle, legUp(k.o.pel, ankle), s * 0.07], ...shoe(tip) }
    },
    knee: () => [-1, 0, 0],
    gear: () => [
      ...wall(0, 1, { height: 2.48, width: 0.75, z: -0.2 }),
      ...([-1, 1] as Side[]).map((s) =>
        box('blocks', [block.wrists + 0.06, block.top / 2, s * (block.apart + 0.04)], [0.17, block.top / 2, 0.11], 'wood', undefined, { r: 0.008 }),
      ),
    ],
  })
}

export const balances: Record<string, Move> = {
  'handstand-kick-up': {
    kind: 'lift',
    seconds: 5,
    rest: 1,
    yaw: -24,
    pitch: 8,
    main: [...deltoids, 'abs', 'obliques'],
    help: ['triceps'],
    touch: {
      ...onHands,
      'toes L': [['floor', 0, 0.24]],
      'toes R': [['floor', 0, 0.05]],
      'heel L': [['wall', 1, 1]],
      'heel R': [['wall', 0.86, 1]],
    },
    // the kick once the front foot has pushed off, and the same way down
    steps: [[0.24, 0.86]],
    pose: kick,
  },
  'handstand-toe-pull': {
    kind: 'rep',
    rest: 2.5,
    // from the side, for the gap between the toes and the wall
    yaw: 4,
    pitch: 5,
    main: [...deltoids, 'abs', 'obliques'],
    help: ['triceps', 'forearms'],
    touch: { ...onHands, 'toes L': [['wall', 0, 0.45]], 'toes R': [['wall', 0, 0.3]] },
    pose: toePull,
  },
  'freestanding-handstand': {
    kind: 'hold',
    yaw: -30,
    pitch: 6,
    main: [...deltoids, 'abs', 'obliques'],
    help: ['triceps', 'forearms'],
    touch: onHands,
    pose: (t) => ({ ...free(0), breath: t }),
  },
  'freestanding-handstand-push-up': {
    kind: 'rep',
    yaw: -24,
    pitch: 8,
    main: deltoids,
    help: ['triceps', 'abs', 'obliques'],
    touch: { ...onHands, head: [['floor', 1, 1]] },
    pose: free,
  },
  'deep-handstand-push-up': {
    kind: 'rep',
    yaw: 50,
    pitch: 8,
    main: deltoids,
    help: ['triceps'],
    touch: { 'hand L': 'blocks', 'hand R': 'blocks', 'toes L': 'wall', 'toes R': 'wall' },
    pose: deep,
  },
}
