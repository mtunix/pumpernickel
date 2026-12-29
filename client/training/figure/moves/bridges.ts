// Bridges: the front to the ceiling, the feet ahead (+x) and the hands behind the head, from a straight line to a full arch.
import { box, wall } from '../gear.ts'
import { plant, within, wristUp } from '../stance.ts'
import type { Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { type V, Y, add, at, cos, front, lean, len, mix, mul, norm, sin, smooth, sub, sum, table } from '../vec.ts'

const down = mul(Y, -1)
const deltoids = ['Deltoid, front', 'Deltoid, side']
const back = 'Erector spinae'
const feetFlat: Move['touch'] = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' }

/** Both feet flat, shoulder width, the ankles over x = 0. */
const standing: Pick<Pose, 'foot' | 'knee'> = {
  foot: (s) => plant(s, [0, 0, s * 0.13], { out: 8 }),
  knee: (s) => [1, 0.6, s * 0.15],
}
/** The palms flat beside the head, the fingers towards the feet and a little out; the elbows point up, and `out` as much. */
const palms = (x: number, y: number, out: number): Pick<Pose, 'grip' | 'palm' | 'point' | 'hand' | 'elbow'> => ({
  grip: 'flat',
  palm: () => down,
  point: (s: Side): V => [1, 0, s * 0.2],
  hand: (s: Side): V => [x, y + wristUp, s * 0.215],
  elbow: (s: Side): V => [-0.8, 1, s * out],
})
/**
 * On the heels, which stay at x, and on straight arms, the hands at x = 0: the legs rise by `rise` degrees to the hips, the
 * toes point by `point`, and the trunk leans back until the shoulders are an arm's length from the hands.
 */
function straight(rise: number, x: number, point: number) {
  const up = 90 - rise - point // of the foot, from level
  const ankle: V = [x + 0.052 * cos(up) - 0.061 * sin(up), mix(0.022, 0.016, point / 25) + 0.052 * sin(up) + 0.061 * cos(up), 0]
  const pel = add(ankle, mul([-cos(rise), sin(rise), 0], 0.856))
  let [a, b] = [-85, 0]
  for (let i = 0; i < 24; i++) {
    const p = (a + b) / 2
    const shoulder = sum(pel, mul(lean(p), 0.488), mul(front(p), -0.012))
    // (from upright on they come over the hands and down behind them)
    if (Math.hypot(shoulder[0], shoulder[1] - wristUp) > mix(0.5405, 0.552, point / 26)) b = p
    else a = p
  }
  return { pel, ankle, p: (a + b) / 2 }
}

/** A sturdy bench as deep as a sofa's seat, its front edge at x and its top at `top`. */
function wideBench(x: number, top: number): Gear[] {
  const [deep, wide] = [0.27, 0.42]
  const parts = [box('bench', [x - deep, top - 0.035, 0], [deep, 0.035, wide], 'pad', undefined, { r: 0.014 })]
  parts.push(box('bench', [x - deep, top - 0.085, 0], [deep - 0.03, 0.015, wide - 0.03], 'wood'))
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      parts.push(box('bench', [x - deep + a * (deep - 0.055), (top - 0.1) / 2, b * (wide - 0.055)], [0.024, (top - 0.1) / 2, 0.024], 'wood'))
  return parts
}

// ---------- bending back from standing ----------

/**
 * A flat hand turned by `angle` about the figure's side axis: -180 straight up with the palm ahead, 0 pointing down with
 * the palm to the back, 90 flat on the floor, the fingers towards the feet.
 */
const turned = (angle: number, s: Side): { point: V; palm: V } => ({ point: [sin(angle), -cos(angle), s * 0.12], palm: [-cos(angle), -sin(angle), 0] })
/** The wrist of such a hand on a floor, its fingertips at `tip`: first only these are down, flat the palm too. */
const behindTip = (tip: V, angle: number) =>
  sum(tip, mul([sin(angle), -cos(angle), 0], -0.164), mul([-cos(angle), -sin(angle), 0], -mix(0.011, wristUp, smooth((angle - 66) / 23))))

/** The hips and the spine, evenly along the way: x and y of the hips, the trunk's lean and the arch. */
type Way = [x: number, y: number, p: number, bend: number][]
function along(way: Way, t: number) {
  const [x, y, p, bend] = [0, 1, 2, 3].map((i) =>
    table(
      way.map((station) => station[i]),
      t,
    ),
  )
  return { pel: [x, y, 0] as V, p, bend, from: 0.08 }
}
/** Overhead: the elbows point ahead of the body, and `out` as much to the side. */
const elbowsAhead =
  (out: number) =>
  (s: Side, k: Skeleton): V =>
    add(k.spine(0.5).f, [0, 0, s * out])

/**
 * Down to a folded mat with the hips ahead of the feet and the weight over them for as long as the back and the hips let
 * it: for the last bit the hands reach on and catch it at `meets`. Then the palms come down and the arch grows full.
 */
const matTop = 0.18
const meets = 0.6
const toMat: Way = [
  [0, 0.928, 0, 0],
  [0.12, 0.919, -13, -15],
  [0.175, 0.902, -22, -28],
  [0.192, 0.87, -30.5, -38.5],
  [0.183, 0.845, -36.5, -43],
  [0.13, 0.82, -45.2, -44.6],
  [0.045, 0.783, -57.5, -44.8],
  [-0.058, 0.772, -61, -42],
  [-0.155, 0.757, -64.5, -40],
  [-0.238, 0.777, -67.6, -41.6],
  [-0.303, 0.812, -70.9, -44.3],
]
/** From the shoulder to the wrist when the fingertips land. */
const landing: V = [-0.236, -0.474, 0.04]
function bendBack(t: number): Pose {
  const body = along(toMat, t)
  const chest = body.p + body.bend
  const tip: V = [-0.74, matTop, 0]
  const overhead = table([0, 8, 14, 18, 24, 34], t / meets) - chest - 180
  // the fingertips reach down before they land, and the palms follow
  const angle = t < meets ? mix(overhead, -5, Math.max(0, (t - 0.36) / (meets - 0.36)) ** 2) : mix(-5, 89, 1 - Math.max(0, 1 - (t - meets) / 0.4) ** 1.5)
  return {
    ...standing,
    ...body,
    head: chest - 4,
    drop: -0.03 * smooth(t / meets),
    grip: 'flat',
    palm: (s) => turned(angle, s).palm,
    point: (s) => turned(angle, s).point,
    hand: (s, k) => {
      if (t >= meets) return add(behindTip(tip, angle), [0, 0, s * 0.2])
      // straight overhead, then more and more as they reach the mat, where the elbows give
      const reach = Math.max(0, (t - 0.35) / (meets - 0.35))
      const [x, y, z] = landing
      const way: V = [x, y, s * z]
      return add(k.sh(s), mul(norm(at(turned(overhead, s).point, norm(way), smooth(reach))), mix(0.546, len(way), smooth(reach))))
    },
    elbow: elbowsAhead(0.5),
    gear: () => [box('mat', [-0.84, matTop / 2, 0], [0.28, matTop / 2, 0.45], 'pad', undefined, { r: 0.012 })],
  }
}

// ---------- down a wall ----------

/** The wall's face, an arm's length behind the feet. */
const wallAt = -0.92
/** The body after each step of the walk: standing, leant back to the wall, then a hand lower with every step. */
const downWall: Way = [
  [0, 0.928, 0, 0],
  [0.159, 0.888, -22, -38],
  [0.02, 0.918, -27.2, -38.3],
  [0.012, 0.917, -28, -38.2],
  [0.01, 0.904, -31.5, -38.7],
  [0.016, 0.874, -37.2, -39.2],
  [0.02, 0.84, -43.4, -39.8],
  [0.004, 0.818, -49.5, -40.9],
  [-0.028, 0.797, -55.4, -41.8],
  [-0.062, 0.77, -61.7, -42],
  [-0.095, 0.737, -67.6, -41.8],
  [-0.135, 0.685, -77.5, -42.6],
  [-0.19, 0.68, -81.5, -42.5],
  [-0.214, 0.711, -80.8, -44.5],
]
const steps = downWall.length - 1
/** Where a hand is put: its wrist (how high on the wall, or on the floor), how it is turned, and after which step it is there. */
type Put = { after: number; at: V; angle: number }
const onWall = (after: number, y: number): Put => ({ after, at: [wallAt + wristUp, y, 0], angle: 0 })
const onFloor = (after: number): Put => ({ after, at: [-0.72, wristUp, 0], angle: 89 })
/** The fingertips on the floor, where a hand on it has them. */
const tips: V = [-0.556, 0, 0]
const puts: Record<Side, Put[]> = {
  1: [onWall(1.8, 1.26), onWall(3, 1.08), onWall(5, 0.84), onWall(7, 0.6), onWall(9, 0.36), onFloor(11)],
  [-1]: [onWall(2, 1.2), onWall(4, 0.96), onWall(6, 0.72), onWall(8, 0.48), onWall(10, 0.245), onFloor(12)],
}

/** The walk, u steps into it. */
function handsDown(u: number): Pose {
  const body = along(downWall, u / steps)
  const chest = body.p + body.bend
  // over the right hand while the left one goes down to the floor
  body.pel[2] = 0.055 * smooth((u - 10.4) / 0.8) * smooth(12.7 - u)
  /** Overhead until its first place on the wall, from there on in one step to the next place. */
  const placed = (s: Side, k: Skeleton) => {
    const [first, ...later] = puts[s]
    const start = first.after - (s > 0 ? 1.8 : 1.5)
    const near = smooth((u - start) / (first.after - start))
    const free = -180 - chest + 6 * Math.min(u, 1)
    let angle = mix(free, first.angle, near ** 2)
    // the fingertips come to the wall first, then the palm
    const clear = wallAt + Math.max(wristUp, 0.012 - 0.172 * sin(angle))
    let wrist: V = [clear, first.at[1], 0]
    for (const next of later) {
      const done = smooth(u - next.after + 1)
      const off = sin(180 * done)
      wrist = add(at(wrist, next.at, done), next.angle ? [0.02 * off, 0.06 * off, 0] : [0.05 * off, 0, 0])
      angle = mix(angle, next.angle, done) - (next.angle ? 0 : 14 * off)
    }
    // on the floor the fingertips are first too: the right palm comes down while the left hand steps
    if (s > 0 && u > 10) {
      const landed = mix(74, 89, smooth(u - 11))
      const done = smooth(u - 10)
      angle = mix(0, landed, done)
      const off = sin(180 * done)
      wrist = add(at([wallAt + wristUp, 0.36, 0], behindTip(tips, landed), done), [0.02 * off, 0.06 * off, 0])
    }
    const shoulder = k.sh(s)
    const way = sub(add(wrist, [0, 0, s * 0.21]), shoulder)
    const towards = norm(at(turned(free, s).point, norm(way), near))
    const reached = add(shoulder, mul(towards, within([0, 0, 0], [mix(0.546, len(way), near), 0, 0], 0.548)[0]))
    return { wrist: u < first.after ? ([Math.max(reached[0], clear), reached[1], reached[2]] as V) : reached, angle }
  }
  return {
    ...standing,
    ...body,
    head: chest - table([0, 12, 14, 16, 26], u / steps),
    grip: 'flat',
    palm: (s, k) => turned(placed(s, k).angle, s).palm,
    point: (s, k) => turned(placed(s, k).angle, s).point,
    hand: (s, k) => placed(s, k).wrist,
    elbow: elbowsAhead(0.9),
    gear: () => wall(wallAt, 1, { height: 1.7, width: 0.9 }),
  }
}
/** Each hand where it was put, but while it steps. */
const touchedDown = (s: Side): [string, number, number][] =>
  puts[s].map(({ after, angle }, i) => [angle ? 'floor' : 'wall', after / steps, ((puts[s][i + 1]?.after ?? steps + 1) - 1) / steps])

export const bridges: Record<string, Move> = {
  'straight-bridge': {
    kind: 'lift',
    rest: 1,
    yaw: 18,
    pitch: 6,
    main: ['glutes'],
    help: ['hams', 'Deltoid, rear'],
    touch: { 'heel L': 'floor', 'heel R': 'floor', 'hand L': 'floor', 'hand R': 'floor', hips: [['floor', 0, 0]] },
    pose(t) {
      const point = mix(4, 26, t)
      const { pel, ankle, p } = straight(mix(3.7, 20.5, t), 1.09, point)
      return {
        pel,
        p,
        head: p * 0.9,
        grip: 'flat',
        palm: () => down,
        point: (s) => [0.6, 0, s],
        hand: (s) => [0, wristUp, s * 0.28],
        elbow: () => [-1, 0, 0],
        foot: (s) => ({ ankle: add(ankle, [0, 0, s * 0.07]), point }),
        knee: () => Y,
        gear: () => [],
      }
    },
  },
  'incline-bridge': {
    kind: 'lift',
    yaw: 18,
    pitch: 8,
    main: ['glutes', ...deltoids],
    help: [back, 'triceps'],
    touch: { ...feetFlat, 'hand L': 'bench', 'hand R': 'bench', hips: [['floor', 0, 0]], head: [['bench', 0, 0]] },
    pose(t) {
      const top = 0.42
      return {
        ...standing,
        ...palms(-0.862, top, 0.5),
        pel: [mix(-0.295, -0.172, t), mix(0.142, 0.795, t), 0],
        p: mix(-46, -60, t),
        bend: mix(-3, -36, t),
        from: 0.08,
        head: table([-92, -95, -100, -106, -112], t),
        nod: mix(-0.004, 0.022, t),
        gear: () => wideBench(-0.725, top),
      }
    },
  },
  bridge: {
    kind: 'lift',
    rest: 1,
    yaw: 18,
    pitch: 8,
    main: ['glutes', ...deltoids],
    help: [back, 'triceps'],
    touch: { ...feetFlat, 'hand L': 'floor', 'hand R': 'floor', hips: [['floor', 0, 0]], 'upper back': [['floor', 0, 0]], head: [['floor', 0, 0]] },
    pose(t) {
      return {
        ...standing,
        ...palms(-0.92, 0, mix(1.35, 0.4, t)),
        pel: [mix(-0.27, -0.406, t), mix(0.143, 0.724, t), 0],
        p: mix(-93, -81.5, t),
        bend: mix(0, -44, t),
        from: 0.08,
        head: table([-91, -100, -112, -126, -140], t),
        nod: mix(-0.003, 0.022, t),
        gear: () => [],
      }
    },
  },
  'wall-walk-bridge': {
    kind: 'path',
    seconds: 26,
    keys: 120,
    yaw: 18,
    pitch: 8,
    main: ['glutes', ...deltoids],
    help: [back, 'triceps', 'abs'],
    touch: { ...feetFlat, 'hand L': touchedDown(-1), 'hand R': touchedDown(1) },
    pose: (t) => handsDown(t * steps),
  },
  'stand-to-stand-bridge': {
    kind: 'rep',
    seconds: 11,
    rest: 0.6,
    keys: 48,
    yaw: 18,
    pitch: 8,
    main: ['glutes', ...deltoids],
    help: [back, 'triceps', 'abs', 'quads'],
    swing: [[0.47, meets]], // the last bit, which the hands catch
    touch: { ...feetFlat, 'hand L': [['mat', meets, 1]], 'hand R': [['mat', meets, 1]] },
    pose: bendBack,
  },
}
