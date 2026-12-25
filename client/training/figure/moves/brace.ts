import { anchor, band, bench, box, cableStation, disc, dumbbell, kettlebell, level, line, rod } from '../gear.ts'
import { ankleUp, hang, onBall, plant, wristUp } from '../stance.ts'
import type { Foot, Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { shoeOf, size } from '../skeleton.ts'
import { type V, X, Y, Z, add, at, clamp, cos, cross, dot, front, lean, len, mix, mul, norm, reject, sin, smooth, spin, sub, sum, table } from '../vec.ts'

const feetFlat = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' } as const

/** 0 → 1 → 0 while u goes 0…1, staying at 1 a moment in between; 0 outside. */
const outAndBack = (u: number, hold = 0.16) => smooth(u / (0.5 - hold / 2)) * smooth((1 - u) / (0.5 - hold / 2))

// ---------- face down on hands or forearms and the balls of the feet ----------

/**
 * One line from the heels to the shoulders, which are at this height over x = 0; the feet on the balls, the heels over them.
 * `back` is where the balls of the feet are.
 */
function straightBody(shoulders: number) {
  const lift = 78
  const ankle = 0.013 + 0.125 * sin(lift) + 0.06 * cos(lift)
  const p = (Math.acos((shoulders + 0.015 - ankle) / 1.346) * 180) / Math.PI
  const pel: V = [-0.488 * sin(p) - 0.015 * cos(p), ankle + 0.858 * cos(p), 0]
  const back = pel[0] - 0.858 * sin(p) + 0.125 * cos(lift) - 0.06 * sin(lift)
  return { p, pel, back, lift }
}

// ---------- on the side, on one forearm ----------

const rolled = ([x, y, z]: V, roll: number): V => [x, y * cos(roll) - z * sin(roll), y * sin(roll) + z * cos(roll)]
/** Where the elbow rests, and the shoulder over it. */
const elbowRest: V = [0, 0.0365, 0]
/**
 * From the hip joints to the lower (right) shoulder of a body rolled by `roll`, its trunk bent sideways by `side`:
 * z along the floor towards the head, y up.
 */
function toLowerShoulder(roll: number, side: number): V {
  let [y, z] = [-0.12, 0]
  for (let v = -0.12; v < 0.487; v += 0.02) {
    const b = side * smooth((v - 0.03) / 0.36)
    y += 0.02 * cos(b)
    z += 0.02 * sin(b)
  }
  y -= 0.172 * sin(side)
  z += 0.172 * cos(side)
  return rolled([0, y, z], roll)
}
/** The pose of a side plank on the right forearm, the left hand on the hip; the shoulder `z` towards the head from the elbow, `up` higher than straight over it. */
function onOneForearm(
  roll: number,
  side: number,
  z = 0,
  up = 0,
): Pick<Pose, 'pel' | 'p' | 'roll' | 'side' | 'head' | 'tilt' | 'grip' | 'palm' | 'point' | 'arm'> {
  const shoulder: V = [0.015, elbowRest[1] + Math.sqrt(0.09 - z * z) + up, z]
  return {
    pel: sub(shoulder, toLowerShoulder(roll, side)),
    p: 0,
    roll,
    side,
    head: 0,
    tilt: side,
    grip: 'flat',
    palm: (s, k) => (s > 0 ? [0, -1, 0] : k.R([0, -0.25, 1])),
    point: (s, k) => (s > 0 ? [1, Math.max(-0.215, -0.1 - 0.009 * Math.max(0, -side)), 0] : k.R([0.35, -1, 0.1])),
    arm: (s, k) => {
      if (s > 0) return [sub(elbowRest, k.sh(s)), [1, Math.min(0.045, Math.max(0, -0.0045 * side)), 0]]
      const elbow = k.R([-0.85, 0.05, -1])
      return towards(k.sh(s), k.B(0.003, 0.075, -0.172), elbow)
    },
  }
}
/** The feet of a side plank: the lower one on its outer edge, its ankle here, the other on top of it. */
function stackedFeet(pel: V, ankle: V): Pick<Pose, 'foot' | 'knee'> {
  return {
    foot: (s, k) => {
      if (s < 0) return { ankle: sum(ankle, mul(k.R(Z), -0.061), mul(k.R(Y), 0.008)), point: 8 }
      const leg = norm(sub(ankle, add(pel, mul(k.R(Z), 0.088))))
      const ahead = norm([1, 0.09, 0])
      return { ankle, ...shoeOf(ahead, norm(sub(leg, mul(ahead, leg[0] * ahead[0] + leg[1] * ahead[1])))) }
    },
    knee: () => X,
  }
}
/** Upper arm and forearm that bring the wrist to a place. */
function towards(shoulder: V, wrist: V, pole: V): [V, V] {
  const d = sub(wrist, shoulder)
  const n = Math.min(len(d), 0.549)
  const u = norm(d)
  const x = (0.3 ** 2 - 0.25 ** 2 + n * n) / (2 * n)
  const out = norm(sub(pole, mul(u, pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2])))
  const elbow = add(mul(u, x), mul(out, Math.sqrt(Math.max(0, 0.09 - x * x))))
  return [elbow, sub(mul(u, n), elbow)]
}

/** A handle long enough for two fists, on a stirrup that leaves room for them; its eye is where the cable hangs on. */
function longHandle(c: V, axis: V, from: V): { gear: Gear[]; eye: V } {
  const pull = sub(from, c)
  const d = norm(sub(pull, mul(axis, dot(pull, axis))))
  const p = (along: number, out: number) => sum(c, mul(axis, along), mul(d, out))
  const eye = p(0, 0.17)
  return {
    eye,
    gear: [
      rod('handle', p(-0.1, 0), p(0.1, 0), 0.0145, 'metal', { joins: ['cable'] }),
      ...[-1, 1].map((s) => line('handle', [p(s * 0.097, 0), p(s * 0.097, 0.062), eye], 0.0055, 'metal', { joins: ['cable'] })),
    ],
  }
}

// ---------- standing beside a cable or a band, both hands on one handle ----------

/** Fists one over the other round an upright handle at `g`, the upper one's side given, their knuckles `ahead`. */
const stacked = (g: V, axis: V, ahead: V, upper: Side, palmFor: (s: Side) => V): Pick<Pose, 'palm' | 'point' | 'axis' | 'hand'> => ({
  palm: palmFor,
  axis: () => axis,
  point: () => ahead,
  hand: (s) => add(g, mul(axis, s * upper * 0.043)),
})

/** A loop of band from a ring round the hands and back: both strands tight. */
function bandLoop(from: V, g: V, axis: V, slack: number): Gear {
  const away = norm(sub(from, g))
  const [top, low] = [add(g, mul(axis, 0.092)), add(g, mul(axis, -0.092))]
  const ring = (side: number) => sum(from, mul(axis, side * 0.012), mul(away, -0.01))
  return band([ring(1), add(top, mul(away, 0.01)), top, low, add(low, mul(away, 0.01)), ring(-1)], slack, {
    across: add(mul(axis, 0.8), mul(cross(axis, away), 0.6)),
    w: 0.018,
  })
}

/** The press straight ahead from the chest, square to a pull from the left. */
function pallof(t: number) {
  const g: V = [mix(0.2, 0.605, t), 1.285, 0]
  return {
    g,
    pose: {
      pel: [-0.02, 0.895, 0] as V,
      p: 3,
      head: 2,
      blade: mix(-4, 2, t),
      ...stacked(g, Y, [1, mix(0.25, 0, t), 0], 1, (s) => [0.25, 0, -s]),
      elbow: (s: Side): V => [-0.4, -1, s * mix(0.75, 0.45, t)],
      foot: (s: Side) => plant(s, [0, 0, s * 0.17], { out: 10 }),
      knee: (s: Side): V => [1, 0, s * 0.2],
    },
  }
}

/** Where the cable or the band of a chop comes from: high on the right, and ahead enough to stay clear of the arms. */
const chopFrom: V = [0.62, 1.95, 1.05]
/**
 * The chop's arc from over the right shoulder to the left hip, turning on the right foot. The arms stay long, so the
 * hands keep their distance from the chest and the hips and the trunk do the turning.
 */
function chop(t: number, pivot: number) {
  const turn = mix(20, -26, t)
  const p = mix(2, 15, t)
  const pel: V = [-0.02, 0.885, mix(0.045, -0.055, t)]
  const a = mix(47, -58, t)
  const rise = mix(26, -40, smooth(t))
  const arms: V = [cos(rise) * cos(a), sin(rise), cos(rise) * sin(a)]
  const spine = mul(lean(p), 0.47)
  const chest = add(pel, [spine[0] * cos(turn), spine[1], spine[0] * sin(turn)])
  const g = add(chest, mul(arms, table([0.618, 0.617, 0.612, 0.605, 0.594], t)))
  const axis = norm(cross(sub(chopFrom, g), arms))
  const heel = pivot * smooth((t - 0.25) / 0.75)
  return {
    g,
    axis,
    pose: {
      pel,
      p,
      turn,
      twist: mix(28, -30, t),
      head: mix(-2, 14, t),
      ...stacked(g, axis, arms, -1, (s) => mul(cross(axis, arms), s)),
      elbow: (s: Side): V => [-0.3 * cos(a), -1, s * 0.5 - 0.3 * sin(a)],
      foot: (s: Side) => (s > 0 ? pivotFoot([0.12, 0, 0.29], mix(18, -28, smooth(t)), heel) : plant(s, [0, 0, -0.25], { out: 16 })),
      knee: (s: Side): V => (s > 0 ? [1, 0, mix(0.35, -0.45, t)] : [1, 0, -0.3]),
    },
  }
}
/** The right foot turning on its ball, which stays at `ball`: pointing out by so many degrees, the heel up by so many. */
const pivotFoot = (ball: V, out: number, heel: number) => plant(1, sub(ball, [0.125 * cos(out), 0, 0.125 * sin(out)]), { out, heel })

// ---------- walking on the spot ----------

/** A foot that points down by `pitch` degrees (its toes flat behind, or the heel first): ball, toes and heel from the ankle. */
const pitched = (ankle: V, pitch: number, curl = Math.max(0, pitch)): Foot => ({
  ankle,
  ...shoeOf([cos(pitch), -sin(pitch), 0], [-sin(pitch), -cos(pitch), 0], curl),
})
/** The foot at a moment of its step: three fifths on the ground, going back evenly by `stride`; the rest through the air. */
function stepping(u: number, stride: number, z: number): Foot {
  const down = 0.62
  const place = (v: number) => stride * (0.5 - v / down) + 0.02
  // heel up over the ball before it leaves the ground
  const rising = (v: number) => 34 * smooth((v - 0.36) / 0.26) ** 1.5
  if (u <= down) return plant(1, [place(u), 0, z], { heel: rising(u) })
  const v = (u - down) / (1 - down)
  const off = plant(1, [place(down), 0, z], { heel: rising(down) }).ankle
  const on: V = [place(0), 0.073, z]
  // on at the speed of the ground at both ends, so nothing jerks
  const slope = (-stride / down) * (1 - down)
  const x = off[0] * (1 + 2 * v) * (1 - v) ** 2 + on[0] * v * v * (3 - 2 * v) + slope * v * (1 - v) ** 2 - slope * v * v * (1 - v)
  const pitch = mix(34, 0, smooth(v * 1.35)) - 8 * Math.sin(Math.PI * clamp((v - 0.35) / 0.65))
  return pitched([x, mix(off[1], on[1], smooth(v)) + 0.045 * Math.sin(Math.PI * v), z], pitch, mix(34, 0, smooth(v * 2)))
}

/** An ab wheel on the floor with its middle at c, turned by `turned` degrees. */
function abWheel(c: V, turned: number): Gear[] {
  const spoke = (a: number) => add(c, mul([cos(a), sin(a), 0], 0.05))
  return [
    disc('ab wheel', c, Z, 0.095, 0.022, 'plate', { dished: true }),
    rod('ab wheel', add(c, [0, 0, -0.165]), add(c, [0, 0, 0.165]), 0.0145),
    ...[0, 120, 240].map((a) => rod('ab wheel', add(spoke(a - turned), [0, 0, -0.0235]), add(spoke(a - turned), [0, 0, 0.0235]), 0.011)),
  ]
}

/** Lying on the back, the lower back pressed to the floor. */
const pressed = { pel: [0, 0.1435, 0] as V, p: -101, bend: 16, head: -92, nod: -0.02 }

// ---------- the Turkish get-up ----------

/** How the trunk lies in the room: which way the head is from the hips, and which way the belly faces. */
type Heading = { up: V; belly: V }
/** One place the get-up passes: the hips, the trunk, and how the trunk is bent; the lifted hand's shoulder ends over it all. */
type Station = Heading & { at: number; hips: V; bend: number; from: number; side: number; twist: number }

/** The leans, turn and roll (types.ts, Pose) of a trunk that lies so in the room. */
function anglesOf({ up, belly }: Heading) {
  const u = norm(up)
  const f = norm(sub(belly, mul(u, dot(belly, u))))
  const r = cross(f, u)
  // turn about the vertical, then roll about the level, then lean: read off from where u, f and r point
  const roll = degrees(Math.asin(clamp(-r[1], -1, 1)))
  const turn = degrees(Math.atan2(-r[0], r[2]))
  const p = degrees(Math.atan2(-f[1], u[1]))
  return { p, roll, turn }
}
const degrees = (radians: number) => (radians * 180) / Math.PI

/** Where things stay on the floor: the free elbow and hand, the foot beside the seat, the other heel, and later that side's knee. */
const spot = {
  elbow: [-0.34, 0.033, -0.42] as V,
  hand: [-0.2, wristUp, -0.62] as V,
  foot: [0.38, 0, 0.13] as V,
  heel: [0.815, 0.082, -0.3] as V,
  knee: [-0.03, 0.064, -0.28] as V,
}
const stations: Station[] = [
  // on the back
  { at: 0, hips: [-0.006, 0.1425, 0], up: [-0.997, -0.08, 0], belly: [0, 1, 0], bend: 3, from: 0.1, side: 0, twist: 0 },
  // curled up off the shoulders, the lower back still down
  { at: 0.04, hips: [0.01, 0.158, -0.044], up: [-0.964, -0.255, 0.069], belly: [-0.094, 0.989, -0.117], bend: 40, from: 0.1, side: 2, twist: -7 },
  // a push of the foot rolls it over to the free side, onto the elbow: for a moment only the swing carries it
  { at: 0.062, hips: [-0.016, 0.188, -0.015], up: [-0.957, -0.273, 0.098], belly: [-0.103, 0.711, -0.696], bend: 68, from: 0.08, side: 14, twist: -30 },
  { at: 0.077, hips: [-0.026, 0.1855, -0.045], up: [-0.99, 0.008, -0.14], belly: [-0.171, 0.718, -0.675], bend: 75, from: 0.07, side: 8, twist: -41 },
  { at: 0.091, hips: [0.038, 0.198, -0.057], up: [-0.963, 0.086, -0.256], belly: [-0.201, 0.616, -0.762], bend: 67, from: 0.03, side: 7, twist: -35 },
  { at: 0.102, hips: [0.022, 0.194, -0.113], up: [-0.962, 0.169, -0.214], belly: [-0.003, 0.741, -0.672], bend: 68, from: 0.07, side: 0, twist: -15 },
  { at: 0.11, hips: [-0.024, 0.1845, -0.081], up: [-0.949, 0.234, -0.198], belly: [0.12, 0.733, -0.669], bend: 71, from: 0.07, side: -1, twist: -19 },
  // the shoulder over the elbow, and the back straightens
  { at: 0.124, hips: [-0.014, 0.183, -0.101], up: [-0.942, 0.203, -0.26], belly: [0.018, 0.776, -0.63], bend: 64, from: 0.08, side: 1, twist: -12 },
  { at: 0.138, hips: [-0.02, 0.18, -0.056], up: [-0.81, 0.463, -0.361], belly: [0.248, 0.756, -0.606], bend: 35, from: 0.06, side: -7, twist: -14 },
  { at: 0.147, hips: [0.001, 0.186, -0.024], up: [-0.771, 0.505, -0.404], belly: [0.269, 0.762, -0.613], bend: 26, from: 0.04, side: -9, twist: -12 },
  { at: 0.155, hips: [0.028, 0.1805, -0.001], up: [-0.71, 0.56, -0.42], belly: [0.318, 0.748, -0.583], bend: 20, from: 0.03, side: -9, twist: -10 },
  // on the straight arm, sitting
  { at: 0.26, hips: [0.03, 0.164, -0.03], up: [-0.524, 0.783, -0.336], belly: [0.779, 0.572, -0.259], bend: 12, from: 0.04, side: 0, twist: -8 },
  // the weight over to the hand and the feet, before the hips let go of the floor
  { at: 0.31, hips: [0.07, 0.189, -0.075], up: [-0.296, 0.836, -0.463], belly: [0.702, 0.652, -0.286], bend: 15, from: 0.04, side: -4, twist: -4 },
  // the hips up
  { at: 0.39, hips: [0.059, 0.387, -0.076], up: [-0.428, 0.754, -0.499], belly: [0.615, 0.65, -0.446], bend: 17, from: 0.04, side: -26, twist: -9 },
  // the leg swept back: on hand, knee and foot
  { at: 0.53, hips: [0.021, 0.566, -0.213], up: [-0.424, 0.538, -0.728], belly: [0.769, -0.093, -0.632], bend: 11, from: 0.04, side: -23, twist: -8 },
  // the hips back over the knee: the hand is free
  { at: 0.59, hips: [-0.052, 0.55, -0.154], up: [-0.579, 0.584, -0.569], belly: [0.975, 0.067, -0.212], bend: -16, from: 0.04, side: -29, twist: -14 },
  // upright on one knee
  { at: 0.71, hips: [0, 0.491, -0.14], up: [0.03, 1, 0], belly: [1, 0, 0], bend: 0, from: 0.04, side: 0, twist: 0 },
  // standing
  { at: 0.91, hips: [0.415, 0.925, 0.03], up: [0, 1, 0], belly: [1, 0, 0], bend: 0, from: 0.04, side: 0, twist: 0 },
]
/** 0…1, a little slower at both ends. */
const evenly = (u: number) => mix(clamp(u), smooth(u), 0.6)
/** A value on its way through the stations: smooth through each, and slower there. */
function through(t: number, value: (station: Station) => number) {
  let i = 0
  while (i < stations.length - 2 && stations[i + 1].at <= t) i++
  const u = clamp((t - stations[i].at) / (stations[i + 1].at - stations[i].at))
  return table(stations.map(value), (i + evenly(u)) / (stations.length - 1))
}
const throughV = (t: number, value: (station: Station) => V): V => [0, 1, 2].map((i) => through(t, (s) => value(s)[i])) as V

/** The place for a wrist, or as far on the way to it as a straight arm goes. */
const within = (shoulder: V, wrist: V) => at(shoulder, wrist, Math.min(1, 0.546 / len(sub(wrist, shoulder))))

/** The free arm resting on the floor from the elbow to the hand, for where the shoulder is: near their spots, at the bones' lengths. */
function onElbow(shoulder: V) {
  const high = shoulder[1] - spot.elbow[1]
  const across = Math.sqrt(Math.max(0, size.arm ** 2 - high ** 2))
  const to = reject(sub(spot.elbow, shoulder), Y)
  // straight over its elbow the upper arm says nothing about where that is
  const elbow = at(spot.elbow, add(add(shoulder, [0, -high, 0]), mul(norm(to), across)), smooth(across / 0.15))
  const lower = 0.0115 * smooth(high / 0.2) // the point of the elbow, not its side
  const rest = sub(elbow, [0, lower, 0])
  const wrist = add(rest, mul(norm(reject(sub(spot.hand, rest), Y)), size.fore))
  return { elbow: rest, wrist: [wrist[0], wristUp + 0.022, wrist[2]] as V }
}

/** The get-up at t, before its limbs. */
function rising(t: number) {
  const angles = anglesOf({ up: throughV(t, (s) => norm(s.up)), belly: throughV(t, (s) => norm(s.belly)) })
  const pel = throughV(t, (s) => s.hips)
  const [kneeling, upright] = [stations[14].at, stations[16].at]
  if (t > kneeling && t < upright) {
    // the hips turn about the knee that is on the floor
    const hip = add(pel, mul(inRoom([0, 0, 1], angles), -0.088))
    pel[1] += spot.knee[1] + Math.sqrt(0.43 ** 2 - (hip[0] - spot.knee[0]) ** 2 - (hip[2] - spot.knee[2]) ** 2) - hip[1]
  }
  return {
    pel,
    ...angles,
    bend: through(t, (s) => s.bend),
    from: through(t, (s) => s.from),
    side: through(t, (s) => s.side),
    twist: through(t, (s) => s.twist),
  }
}
type Angles = { p: number; roll: number; turn: number }
/** A direction of the body's own plane in the room (as Skeleton.R), and back. */
const inRoom = (v: V, { roll, turn }: Angles) => spin(rolled(v, roll), Y, -turn)
const inBody = (v: V, { roll, turn }: Angles) => rolled(spin(v, Y, turn), -roll)

/** The head turned to look towards `at` from the way the chest faces, by `most` degrees at most: how it leans, tips and looks (types.ts, Pose). */
function lookingAt(target: V, body: ReturnType<typeof rising>, most: number): Pick<Pose, 'head' | 'tilt' | 'look'> {
  // the chest's own up, right and front, before roll and turn
  const lean0 = body.p + body.bend
  const up0 = add(mul(lean(lean0), cos(body.side)), mul(Z, sin(body.side)))
  const right0 = sub(mul(Z, cos(body.side)), mul(lean(lean0), sin(body.side)))
  const front0 = add(mul(front(lean0), cos(body.twist)), mul(right0, sin(body.twist)))
  const wanted = norm(inBody(target, body))
  const axis = cross(front0, wanted)
  const by = Math.min(most, degrees(Math.atan2(len(axis), dot(front0, wanted))))
  const [f, u] = [front0, up0].map((v) => (len(axis) > 1e-3 ? spin(v, norm(axis), by) : v))
  const tilt = degrees(Math.asin(clamp(u[2], -1, 1)))
  const head = degrees(Math.atan2(u[0], u[1]))
  const right = sub(mul(Z, cos(tilt)), mul(lean(head), sin(tilt)))
  return { head, tilt, look: degrees(Math.atan2(dot(f, right), dot(f, front(head)))) }
}

export const brace: Record<string, Move> = {
  'turkish-get-up': {
    kind: 'path',
    seconds: 20,
    keys: 130,
    yaw: 10,
    pitch: 14,
    one: 1,
    main: ['abs', 'obliques', 'shoulders'],
    help: ['glutes'],
    steps: [[0.795, 0.885]],
    touch: {
      'hand R': 'kettlebell',
      'forearm R': 'kettlebell',
      'ball R': 'floor',
      'heel R': 'floor',
      hips: [['floor', 0, 0.29]],
      'upper back': [['floor', 0, 0]],
      head: [['floor', 0, 0]],
      'elbow L': [['floor', 0, 0.15]],
      'hand L': [['floor', 0, 0.59]],
      'heel L': [
        ['floor', 0, 0.39],
        ['floor', 0.91, 1],
      ],
      'knee L': [['floor', 0.54, 0.71]],
      'ball L': [
        ['floor', 0.54, 0.785],
        ['floor', 0.91, 1],
      ],
    },
    pose(t) {
      const body = rising(t)
      const off = smooth((t - 0.595) / 0.11) // the free hand leaves the floor
      const sweep = evenly((t - 0.395) / 0.135) // the straight leg goes back under the hips
      const step = smooth((t - 0.785) / 0.11) // and at last steps up beside the other
      const back = norm([-0.2, 0, 1]) // of the lifted hand and forearm: the ball hangs there
      // the free hand: its wrist a little higher while the forearm lies
      const lying = 1 - smooth((t - 0.162) / 0.045)
      const planted = (k: Skeleton) => at(spot.hand, onElbow(k.sh(-1)).wrist, lying)
      const free = (k: Skeleton): V => add(k.sh(-1), [0.06, -0.52, -0.12])
      const behind: V = [spot.knee[0] - 0.42, 0.1475, spot.knee[2]]
      const beside: V = [spot.foot[0], ankleUp, -0.08]
      return {
        ...body,
        // the eyes on the weight, all the way up
        ...lookingAt(Y, body, 48),
        nod: mix(-0.006, 0.022, smooth(t / 0.08)),
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        palm: (s) => (s > 0 ? mul(back, -1) : norm(at([0.18 * lying, -1, 0.12 * lying], [0.2, 0, 1], off))),
        point: (s) => (s > 0 ? [0.21 * back[0], 1, 0.21 * back[2]] : norm(at([0.55, -0.05 - 0.12 * lying, -0.83], [0.1, -1, 0], off))),
        axis: (s) => (s > 0 ? [1, 0, 0.2] : undefined),
        hand: (s, k) => (s > 0 ? add(k.sh(1), [0, 0.62, 0]) : within(k.sh(-1), at(planted(k), free(k), off))),
        elbow: (s, k) =>
          s > 0 ? [-0.3, 0, 1] : at(sub(onElbow(k.sh(-1)).elbow, at(k.sh(-1), planted(k), 0.5)), [-0.3, 0, -0.15], smooth((t - 0.162) / 0.105)),
        foot: (s) => {
          if (s > 0) return plant(1, spot.foot, { out: 8 })
          if (step) return pitched(add(at(behind, beside, step), [0, 0.1 * Math.sin(Math.PI * step), 0]), mix(78, 0, step))
          return pitched(
            add(at(spot.heel, behind, sweep), [0, 0.085 * Math.sin(Math.PI * sweep), 0]),
            mix(-80, 78, sweep) + 28 * sin(180 * sweep ** 2),
            78 * smooth(sweep * 3 - 2),
          )
        },
        knee: (s) => (s > 0 ? [1, 0.6, 0.15] : at([0.3, 1, -0.2], [1, 0.15, 0.12], sweep)),
        gear: (k) => kettlebell(k.hands[1], add(mul(Y, -cos(58)), mul(back, sin(58))), [1, 0, 0.2], { kg: 16 }),
      }
    },
  },
  plank: {
    kind: 'hold',
    yaw: 28,
    pitch: 10,
    main: ['abs', 'obliques'],
    help: [],
    touch: { 'forearm L': 'floor', 'forearm R': 'floor', 'elbow L': 'floor', 'elbow R': 'floor', 'ball L': 'floor', 'ball R': 'floor' },
    pose(t) {
      const { p, pel, back, lift } = straightBody(0.334)
      return {
        pel,
        p,
        head: p + 3,
        breath: t,
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: (s) => [1, -0.09, -s * 0.12],
        arm: (s) => [
          [0, -1, 0],
          [1, -0.01, -s * 0.12],
        ],
        foot: (s) => onBall(s, [back, 0, s * 0.09], lift),
        knee: () => [0, -1, 0],
        gear: () => [],
      }
    },
  },
  'side-plank': {
    kind: 'hold',
    flank: 1, // the lower side holds
    yaw: 62,
    pitch: 14,
    main: ['obliques'],
    help: ['abs'],
    touch: { 'forearm R': 'floor', 'elbow R': 'floor', 'ball R': 'floor', 'shin L': 'shin R', 'hand L': 'hips' },
    pose(t) {
      const pose = onOneForearm(74.2, 0)
      return { ...pose, ...stackedFeet(pose.pel, add(pose.pel, rolled([0, -0.858, 0.088], 74.2))), breath: t, gear: () => [] }
    },
  },
  'side-plank-hip-dip': {
    kind: 'rep',
    flank: 1,
    yaw: 62,
    pitch: 14,
    main: ['obliques'],
    help: ['abs'],
    touch: { 'forearm R': 'floor', 'elbow R': 'floor', 'ball R': 'floor', 'shin L': 'shin R', 'hand L': 'hips' },
    pose(t) {
      // from a little above the line down to just over the floor, the feet and the elbow staying where they are
      const roll = mix(73, 74.6, t)
      const side = mix(6, -29, t)
      // the shoulder gives way over the elbow by as much as the bent body gets shorter
      const flat = onOneForearm(roll, side)
      const hip = flat.pel[1] - 0.088 * sin(roll)
      const ankle: V = [0.015, 0.0328 + 0.085 * (hip - 0.06), -1.345]
      const pose = onOneForearm(roll, side, ankle[2] + Math.sqrt(0.8585 ** 2 - (hip - ankle[1]) ** 2) - flat.pel[2] - 0.088 * cos(roll), 0.007 * t * t)
      return {
        ...pose,
        ...stackedFeet(pose.pel, ankle),
        gear: () => [],
      }
    },
  },
  'copenhagen-plank': {
    kind: 'hold',
    flank: 1,
    yaw: 100,
    pitch: 5,
    one: -1, // the leg on the bench holds the hips up
    main: ['obliques'],
    help: ['abs', 'adductors'],
    touch: { 'forearm R': 'floor', 'elbow R': 'floor', 'shin L': 'bench', 'hand L': 'hips' },
    pose: (t) => ({
      ...onOneForearm(86, 0),
      breath: t,
      leg: (s, k) => (s > 0 ? [k.R([0, -1, 0.13]), k.R([0, -1, 0.13])] : [k.R([0, -1, 0.06]), k.R([0, -1, 0.06])]),
      flex: (s) => (s > 0 ? 5 : 15),
      gear: () => bench([0.05, 0, -1.2], { length: 1.1 }),
    }),
  },
  'plank-pull-through': {
    kind: 'loop',
    seconds: 7,
    keys: 80,
    yaw: 48,
    pitch: 14,
    main: ['abs', 'obliques'],
    help: [],
    touch: {
      'ball L': 'floor',
      'ball R': 'floor',
      'hand L': [
        ['floor', 0, 0.5],
        ['dumbbell', 0.65, 0.8],
      ],
      'hand R': [
        ['floor', 0.5, 1],
        ['dumbbell', 0.15, 0.3],
      ],
    },
    pose(t) {
      // the right hand fetches the dumbbell from the left, then the left hand fetches it back
      const one: Side = t < 0.5 || t >= 1 ? 1 : -1
      const u = (t * 2) % 1
      const [reach, over] = [smooth((u - 0.02) / 0.17), smooth((u - 0.12) / 0.17)] // first back past the other arm, then over to the handle
      const pull = smooth((u - 0.32) / 0.32)
      const [clear, back] = [smooth((u - 0.65) / 0.13), smooth((u - 0.74) / 0.23)] // off the handle, then ahead to the floor
      const holding = u > 0.29 && u < 0.66
      const working = smooth(u / 0.25) * smooth((1 - u) / 0.3)
      const bell: V = [-0.235, 0.057, one * mix(-0.22, 0.26, pull)]
      const body = straightBody(0.54)
      // the hand from flat on the floor (0) to hanging down, its palm in, its knuckles the way the arm comes (1)
      const turned = (w: number) => {
        const tilt = (v: V) => spin(v, X, w * one * mix(38, -8, pull))
        const point: V = [cos(105 * w), -sin(105 * w), 0]
        return { point: tilt(point), palm: tilt(add(mul([point[1], -point[0], 0], cos(90 * w)), [0, 0, -one * sin(90 * w)])) }
      }
      const grasp = turned(1)
      const there = over - smooth((u - 0.655) / 0.07) // the hand opens before it lifts
      const hand = turned(smooth(u / 0.29) - smooth((u - 0.67) / 0.31))
      const onHandle = sum(bell, mul(grasp.palm, -0.028), mul(grasp.point, -0.058))
      const wrist: V = [
        onHandle[0] * (reach - back ** 1.6),
        mix(wristUp, onHandle[1] + (u < 0.5 ? 0.06 * (1 - over) : 0.008 + 0.13 * clear), u < 0.5 ? reach : 1 - back) +
          0.08 * Math.sin(Math.PI * reach) +
          0.13 * Math.sin(Math.PI * back),
        u < 0.5 ? mix(one * 0.16, onHandle[2], over) : mix(mix(onHandle[2], one * 0.335, clear), one * 0.16, back),
      ]
      return {
        // the hips barely move: only a little over the hand that stays
        pel: add(body.pel, [0, 0, -one * 0.025 * working]),
        p: body.p,
        twist: -one * 13 * working,
        head: body.p + 2,
        look: 0,
        blade: (s) => (s === one ? 12 : 4) * working,
        grip: (s) => (s === one && holding ? 'bar' : 'flat'),
        fingers: (s) => (s === one ? [mix(35, 45, pull) * there, mix(5, mix(50, 62, pull), there), mix(5, mix(30, 40, pull), there)] : [0, 5, 5]),
        axis: (s) => (s === one && holding ? X : undefined),
        palm: (s) => (s === one ? hand.palm : [0, -1, 0]),
        point: (s) => (s === one ? hand.point : X),
        hand: (s) => {
          if (s !== one) return [0, wristUp, s * 0.16]
          return holding ? bell : wrist
        },
        elbow: (s) => [-1, 0, s * 0.5],
        // (the heel on the side of the hand that stays gives a little, so that leg stays long)
        foot: (s) => onBall(s, [body.back + 0.027, 0, s * 0.27], body.lift - (s === one ? 0 : 4 * working), { out: 6 }),
        knee: () => [0, -1, 0],
        gear: () => dumbbell(bell, X, { kg: 10 }),
      }
    },
  },
  'dead-bug': {
    kind: 'loop',
    seconds: 6,
    keys: 32,
    yaw: 30,
    pitch: 16,
    main: ['abs', 'obliques'],
    help: [],
    touch: {
      'low back': 'floor',
      'upper back': 'floor',
      head: 'floor',
      hips: [
        ['floor', 0.2, 0.3],
        ['floor', 0.7, 0.8],
      ],
    },
    pose(t) {
      // the right arm with the left leg, then the left arm with the right leg
      const arm = (s: Side) => outAndBack(s > 0 ? t * 2 : t * 2 - 1)
      return {
        ...pressed,
        grip: 'flat',
        palm: (s) => [0, 0, -s],
        arm: (s) => {
          const a = mix(4, -76, arm(s))
          return [add(lean(a), [0, 0, s * 0.03]), add(lean(a - 5), [0, 0, 0])]
        },
        leg: (s) => {
          const w = arm(-s as Side)
          return [add(lean(mix(0, 79, w)), [0, 0, s * 0.02]), add(lean(mix(90, 84, w)), [0, 0, 0])]
        },
        flex: 12,
        gear: () => [],
      }
    },
  },
  'hollow-hold': {
    kind: 'hold',
    yaw: 24,
    pitch: 12,
    main: ['abs', 'obliques'],
    help: [],
    touch: { hips: 'floor', 'low back': 'floor' },
    pose: (t) => ({
      pel: [0, 0.1435, 0],
      p: -102,
      bend: 42,
      from: 0.09,
      head: -64,
      nod: 0.02,
      breath: t,
      grip: 'flat',
      palm: (s) => [0, 0, -s],
      arm: (s) => [add(lean(-68), [0, 0, s * 0.05]), add(lean(-66), [0, 0, -s * 0.05])],
      elbow: (s) => [0.2, 1, s * 0.6],
      leg: (s) => [add(lean(70), [0, 0, -s * 0.045]), add(lean(71), [0, 0, -s * 0.045])],
      flex: 45,
      gear: () => [],
    }),
  },
  'bird-dog': {
    kind: 'loop',
    seconds: 6,
    keys: 40,
    yaw: 32,
    pitch: 12,
    main: ['abs', 'obliques'],
    help: ['Gluteus maximus'],
    touch: {
      'hand L': [['floor', 0, 0.5]],
      'hand R': [['floor', 0.5, 1]],
      'knee L': [['floor', 0.5, 1]],
      'knee R': [['floor', 0, 0.5]],
    },
    pose(t) {
      const arm = (s: Side) => outAndBack(s > 0 ? t * 2 : t * 2 - 1)
      const sway = -0.03 * (arm(1) - arm(-1)) // a little over the hand and knee that stay
      const p = 78.4
      const pel: V = [0, 0.489, sway]
      return {
        pel,
        p,
        head: p + 4,
        grip: 'flat',
        palm: (s) => at([0, -1, 0], [0, -0.35, -s], arm(s)),
        point: () => X,
        arm: (s) => {
          const a = mix(180, 86, arm(s))
          return [sum(lean(a), [0, 0, -sway * 1.8 * (1 - arm(s)) + s * 0.1 * arm(s)]), sum(lean(a - 4), [0, 0, -sway * 1.8 * (1 - arm(s))])]
        },
        leg: (s) => {
          const w = arm(-s as Side)
          return [add(lean(mix(180, 269, w)), [0, 0, -sway * 2.3 * (1 - w)]), [-1, mix(-0.03, 0.02, w), 0]]
        },
        flex: (s) => mix(60, 20, arm(-s as Side)),
        gear: () => [],
      }
    },
  },
  'ab-wheel-rollout': {
    kind: 'rep',
    yaw: 24,
    pitch: 10,
    main: ['abs', 'obliques'],
    help: [],
    touch: { 'knee L': 'mat', 'knee R': 'mat', 'hand L': 'ab wheel', 'hand R': 'ab wheel' },
    pose(t) {
      const mat = 0.02
      const thigh = mix(0, 60, t)
      // the wheel starts under the shoulders; the trunk sinks just so far that the arms stay all but straight
      const ahead = table([0, 0.13, 0.27, 0.42, 0.55], t)
      const p = table([56.6, 57, 59.4, 65.4, 77.6], t)
      const pel: V = [0.43 * sin(thigh), mat + 0.059 + 0.43 * cos(thigh), 0]
      return {
        pel,
        p,
        bend: mix(12, 5, t),
        head: p + 4,
        // the fists hang on the arms: palms back at first, down when they reach ahead
        palm: (s, k) => norm([0.095 - k.sh(s)[1], -ahead, 0]),
        axis: () => Z,
        hand: (s, k) => [k.sh(s)[0] + ahead, 0.095, s * 0.1],
        elbow: (s) => [-0.3, 0.6, s],
        leg: () => [mul(lean(thigh), -1), [-1, -0.03, 0]],
        flex: 60,
        gear: (k) => [
          box('mat', [-0.2, mat / 2, 0], [0.36, mat / 2, 0.24], 'pad', level),
          ...abWheel([k.hands[1][0], 0.095, 0], ((k.hands[1][0] - 0.4) / 0.095) * (180 / Math.PI)),
        ],
      }
    },
  },
  'band-pallof-press': {
    kind: 'lift',
    rest: 1,
    yaw: 56,
    main: ['abs', 'obliques'],
    help: [],
    held: 'the band',
    touch: { ...feetFlat, 'hand L': 'band', 'hand R': 'band' },
    pose(t) {
      const { g, pose } = pallof(t)
      const from: V = [0.25, 1.285, -1.05]
      return { ...pose, rad: 0.008, gear: () => [bandLoop(from, g, Y, 1.7), ...anchor(from, { away: [0, 0, -1] })] }
    },
  },
  'cable-pallof-press': {
    kind: 'lift',
    rest: 1,
    yaw: 56,
    main: ['abs', 'obliques'],
    help: [],
    held: 'the cable',
    touch: { ...feetFlat, 'hand L': 'handle', 'hand R': 'handle' },
    pose(t) {
      const from: V = [0.25, 1.285, -1.0]
      const grip = (t: number) => longHandle(pallof(t).g, Y, from)
      return {
        ...pallof(t).pose,
        gear: () => [...grip(t).gear, ...cableStation(from, grip(t).eye, grip(0).eye, { facing: [0, 0, 1], height: 1.95 })],
      }
    },
  },
  'russian-twist': {
    kind: 'loop',
    seconds: 4,
    keys: 24,
    yaw: 58,
    pitch: 14,
    main: ['obliques', 'abs'],
    help: [],
    touch: { hips: 'floor', ...feetFlat, 'hand L': 'hand R' },
    pose(t) {
      return {
        pel: [0, 0.1385, 0],
        p: -40,
        bend: 10,
        twist: 42 * sin(360 * t),
        head: -22,
        grip: 'flat',
        // the hands together before the breastbone: they go where the ribs go
        palm: (s, k) => mul(k.spine(0.5).r, -s),
        point: (_, k) => add(k.spine(0.5).f, mul(k.spine(0.5).u, 0.1)),
        hand: (s, k) => k.B(0.33, 0.33, s * 0.021),
        elbow: (s, k) => sum(mul(k.spine(0.5).u, -1), mul(k.spine(0.5).r, s * 0.7)),
        foot: (s) => plant(s, [0.6, 0, s * 0.12], { out: 5 }),
        knee: (s) => [0, 1, s * 0.08],
        gear: () => [],
      }
    },
  },
  'suitcase-carry': {
    kind: 'loop',
    seconds: 1.7,
    keys: 28,
    yaw: 104,
    one: 1,
    flank: -1, // the side away from the weight keeps it upright
    main: ['obliques', 'abs'],
    help: ['forearms'],
    steps: [
      [0.13, 0.49],
      [0.63, 0.99],
    ],
    touch: {
      'hand R': 'dumbbell',
      'ball R': [['floor', 0, 0.6]],
      'heel R': [['floor', 0, 0.35]],
      'ball L': [
        ['floor', 0, 0.1],
        ['floor', 0.5, 1],
      ],
      'heel L': [['floor', 0.5, 0.85]],
    },
    pose(t) {
      const step = (s: Side) => (t + (s > 0 ? 0 : 0.5)) % 1
      const legs = Math.cos(4 * Math.PI * t) // highest over the straight leg, lowest with both feet down
      const swing = 16 * Math.cos(2 * Math.PI * (t - 0.02))
      return {
        pel: [0.06, 0.917 - 0.014 * legs, 0.018 * Math.sin(2 * Math.PI * (t + 0.02)) - 0.055],
        p: 2,
        side: -2,
        turn: 0,
        head: 1,
        palm: (s) => [0, 0, -s],
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        fingers: [22, 32, 22], // the free hand hangs loose
        axis: (s) => (s > 0 ? X : undefined),
        // the loaded arm hangs; the free one swings a little against the leg
        arm: (s) =>
          s > 0
            ? [
                [0.01, -1, 0.2],
                [0.03, -1, 0.13],
              ]
            : [add(lean(180 - swing), [0, 0, -0.14]), add(lean(180 - swing - 14), [0, 0, -0.08])],
        elbow: (s) => [-1, 0, s * 0.3],
        foot: (s) => stepping(step(s), 0.42, s * 0.085),
        knee: () => X,
        gear: (k) => dumbbell(k.hands[1], X, { kg: 16 }),
      }
    },
  },
  'dumbbell-side-bend': {
    kind: 'rep',
    yaw: 104,
    flank: -1, // the side away from the weight lifts it
    main: ['obliques'],
    help: ['abs'],
    touch: { ...feetFlat, 'hand R': 'dumbbell', 'hand L': 'hips' },
    pose(t) {
      return {
        pel: [0, 0.921, mix(-0.012, -0.045, t)],
        p: 1,
        side: mix(-1, 31, t),
        head: 1,
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        palm: (s) => (s > 0 ? [0, 0, -1] : [0, -0.25, 1]),
        point: (s) => (s > 0 ? undefined : [0.35, -1, 0.1]),
        axis: (s) => (s > 0 ? X : undefined),
        hand: (s, k) => (s > 0 ? hang(k, s, 0.01, k.sh(s)[2] + mix(0.085, 0.01, smooth(t * 1.5)), 0.62) : k.B(0.003, 0.075, -0.172)),
        elbow: (s) => (s > 0 ? [-1, 0, 0.3] : [-0.85, 0.05, -1]),
        foot: (s) => plant(s, [-0.01, 0, s * 0.14], { out: 9 }),
        knee: (s) => [1, 0, s * 0.15],
        gear: (k) => dumbbell(k.hands[1], X, { kg: 14 }),
      }
    },
  },
  'cable-wood-chop': {
    kind: 'lift',
    yaw: 66,
    keys: 16,
    main: ['obliques'],
    help: ['abs'],
    held: 'the cable',
    touch: { 'ball R': 'floor', 'ball L': 'floor', 'heel L': 'floor', 'hand L': 'handle', 'hand R': 'handle' },
    pose(t) {
      const grip = (t: number) => {
        const { g, axis } = chop(t, 0)
        return longHandle(g, axis, chopFrom)
      }
      return { ...chop(t, 22).pose, gear: () => [...grip(t).gear, ...cableStation(chopFrom, grip(t).eye, grip(0).eye, { facing: [0, 0, -1], height: 2.3 })] }
    },
  },
  'band-wood-chop': {
    kind: 'lift',
    yaw: 66,
    keys: 16,
    main: ['obliques'],
    help: ['abs'],
    held: 'the band',
    touch: { 'ball R': 'floor', 'ball L': 'floor', 'heel L': 'floor', 'hand L': 'band', 'hand R': 'band' },
    pose(t) {
      const { g, axis, pose } = chop(t, 38)
      return { ...pose, rad: 0.0072, gear: () => [bandLoop(chopFrom, g, axis, 1.45), ...anchor(chopFrom, { away: Z, height: 2.1 })] }
    },
  },
}
