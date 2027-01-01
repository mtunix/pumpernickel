// Feet, hands and bodies put on the ground or on something, for the exercises (moves/).
import { shoeOf, size } from './skeleton.ts'
import type { Foot, Side, Skeleton } from './types.ts'
import { type V, X, Y, add, cos, cross, dot, len, mul, norm, reject, sin, sub, sum } from './vec.ts'

/** The ankle's height over the ground with the foot flat; and of a wrist over it with the palm flat. */
export const ankleUp = 0.073
export const wristUp = 0.022

/** Both feet flat on the floor, as a movement's `touch` says it. */
export const feetFlat = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' } as const

type Plant = {
  /** The toes turned out by so many degrees. */
  out?: number
  /** The heel lifted by so many degrees, over the ball, which stays where it is with the toes flat. */
  heel?: number
  /** Where the toes point (before `out`), and the ground's own up. */
  ahead?: V
  up?: V
}
/** A foot on the ground: `on` is the point of the ground under the ankle while the foot is flat. */
export function plant(s: Side, on: V, { out = 0, heel = 0, ahead = X, up = Y }: Plant = {}): Foot {
  const u = norm(up)
  const a0 = norm(reject(ahead, u))
  const right = cross(a0, u)
  const a = add(mul(a0, cos(out)), mul(right, s * sin(out)))
  const flat = add(on, mul(u, ankleUp))
  const down = mul(u, -1)
  if (!heel) return { ankle: flat, ...shoeOf(a, down) }
  const ball = sum(flat, mul(a, 0.125), mul(down, 0.06))
  const ankle = sum(ball, mul(a, -0.125 * cos(heel) + 0.06 * sin(heel)), mul(u, 0.125 * sin(heel) + 0.06 * cos(heel)))
  const from = (v: V) => sub(v, ankle)
  const [ax, dn] = [add(mul(a, cos(heel)), mul(u, -sin(heel))), add(mul(down, cos(heel)), mul(a, -sin(heel)))]
  return { ankle, ball: from(ball), toe: from(sum(ball, mul(a, 0.06), mul(down, 0.006))), heel: add(mul(ax, -0.052), mul(dn, 0.061)) }
}
/** Only the ball of the foot on an edge: `on` is the point of the ground under the ball; the heel `lift` degrees above it (-: below). */
export function onBall(s: Side, on: V, lift: number, { out = 0, ahead = X, up = Y }: Omit<Plant, 'heel'> = {}): Foot {
  const u = norm(up)
  const a0 = norm(reject(ahead, u))
  const a = add(mul(a0, cos(out)), mul(cross(a0, u), s * sin(out)))
  const down = mul(u, -1)
  const ball = add(on, mul(u, 0.013))
  const ankle = sum(ball, mul(a, -0.125 * cos(lift) + 0.06 * sin(lift)), mul(u, 0.125 * sin(lift) + 0.06 * cos(lift)))
  const [ax, dn] = [add(mul(a, cos(lift)), mul(u, -sin(lift))), add(mul(down, cos(lift)), mul(a, -sin(lift)))]
  return { ankle, ball: sub(ball, ankle), toe: sub(sum(ball, mul(a, 0.06), mul(down, 0.006)), ankle), heel: add(mul(ax, -0.052), mul(dn, 0.061)) }
}

/** The top of the foot on the ground under a level shin (kneeling), toes pointing away: `on` is the point under the ankle. */
export const instep = (on: V): Foot => ({ ankle: add(on, [0, 0.044, 0]), point: 60 })

/** A straight arm hanging from the shoulder: the hand at this x and z, `long` from the shoulder. */
export function hang(k: Skeleton, s: Side, x: number, z: number, long = 0.62): V {
  const sh = k.sh(s)
  return [x, sh[1] - Math.sqrt(Math.max(0.01, long * long - (x - sh[0]) ** 2 - (z - sh[2]) ** 2)), z]
}

/** The place for a wrist, or as far on the way to it as a nearly straight arm goes: it slows down there, it doesn't stop at once. */
export function within(shoulder: V, wrist: V, most = 0.546): V {
  const way = sub(wrist, shoulder)
  const [long, soft] = [len(way), 0.008]
  const near = most - soft
  return long <= near ? wrist : add(shoulder, mul(way, (near + soft * (1 - Math.exp((near - long) / soft))) / long))
}

/** Where the hips are when a leg stands on `ankle`, its knee bent by so many degrees and its shin leaning ahead by so many. */
export function hipsOver(ankle: V, shin: number, knee: number, ahead: V = X): V {
  const a = norm(ahead)
  const dir = (degrees: number) => add(mul(Y, cos(degrees)), mul(a, sin(degrees)))
  return sum(ankle, mul(dir(shin), size.shin), mul(dir(shin - knee), size.thigh))
}
/** The knee's bend in degrees that puts hip and ankle this far apart. */
export const kneeFor = (distance: number) =>
  180 - (Math.acos((size.thigh ** 2 + size.shin ** 2 - Math.min(distance, 0.859) ** 2) / (2 * size.thigh * size.shin)) * 180) / Math.PI

/** The angle between two directions, in degrees. */
export const angle = (a: V, b: V) => (Math.acos(Math.min(1, Math.max(-1, dot(a, b) / (len(a) * len(b))))) * 180) / Math.PI
