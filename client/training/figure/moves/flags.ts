// Human flags: the body held out to the side of an upright pole on two straight arms, the chest facing sideways, the upper
// hand pulling and the lower one pushing; from upside down beside the pole to the whole body in one level line.
import { disc, rod } from '../gear.ts'
import { solve } from '../skeleton.ts'
import type { Gear, Move, Pose, Side } from '../types.ts'
import { type V, Y, add, at, cos, cross, len, mul, norm, sin, sub } from '../vec.ts'

/** The pole stands on x = z = 0, bolted to the floor and the ceiling; the body is held out towards -z, its right side down. */
const thick = 0.021
const ceiling = 2.8
const pole = (): Gear[] => [
  rod('pole', [0, 0.005, 0], [0, ceiling, 0], thick),
  disc('pole', [0, 0.006, 0], Y, 0.11, 0.006, 'metal'),
  disc('pole', [0, ceiling, 0], Y, 0.11, 0.006, 'metal'),
]
/** From the shoulder to the pole's middle, the elbow locked. */
const armLong = 0.62

type Flag = Pick<Pose, 'p' | 'bend' | 'head' | 'side' | 'flex'> & {
  /** How far the hips are tipped over: 90 level, 180 upside down. */
  roll: number
  /** The heights of the lower and the upper hand. */
  hands?: [number, number]
  /** Per leg how far the thigh is bent ahead, how far the knee is bent and how far the leg is out to its side, in degrees. */
  leg: (s: Side) => [hip: number, knee: number, out: number]
  /** Which way the lower arm's elbow points (default: behind the body). */
  elbow?: V
}

function flag(t: number, { hands: [low, high] = [0.8, 1.86], leg, elbow = [-1, 0, 0], ...body }: Flag): Pose {
  const hand = (s: Side): V => [0, s > 0 ? low : high, 0]
  const pose: Pose = {
    pel: [0, (low + high) / 2, -0.95],
    ...body,
    breath: t,
    rad: thick,
    palm: (s, k) => cross(sub(hand(s), k.sh(s)), mul(Y, -1)), // both hands from behind the pole, the thumbs towards each other
    // the wrist bent a little sideways, so that the fist lies squarer round the pole than the arm comes in
    point: (s, k) => {
      const [x, y, z] = norm(sub(hand(s), k.sh(s)))
      return [x, 0.48 * y, z]
    },
    axis: () => Y,
    hand,
    elbow: (s) => (s > 0 ? elbow : [-1, 0, 0]),
    leg: (s, k) => {
      const [hip, knee, out] = leg(s)
      const way = (ahead: number) => k.R([sin(ahead - body.p) * cos(out), -cos(ahead - body.p) * cos(out), s * sin(out)])
      return [way(hip), way(hip - knee)]
    },
    gear: pole,
  }
  // Where both arms are straight: the shoulders as far from the hands as the arms are long, found in a few steps.
  for (let i = 0; i < 8; i++) {
    const k = solve(pose)
    const middle = at(k.sh(1), k.sh(-1), 0.5)
    // (the hands as seen from the middle between the shoulders)
    const [a, b] = ([1, -1] as const).map((s) => sub(hand(s), sub(k.sh(s), middle)))
    const [, dy, dz] = sub(b, a)
    const half = len([0, dy, dz]) / 2
    const out = Math.sqrt(armLong ** 2 - half * half) / (2 * half)
    const to = add(at(a, b, 0.5), [0, dz * out, -dy * out])
    pose.pel = add(pose.pel, [-middle[0], to[1] - middle[1], to[2] - middle[2]])
  }
  return pose
}

const held = {
  kind: 'hold',
  yaw: 90,
  pitch: 6,
  main: ['shoulders', 'lats', 'obliques', 'abs'],
  help: ['triceps', 'biceps', 'forearms'],
  flank: -1, // the upper side keeps the hips from sagging
  held: 'the pole',
  touch: { 'hand L': 'pole', 'hand R': 'pole' },
} satisfies Partial<Move>
const straight = { p: 0, head: 0, flex: 60 }

export const flags: Record<string, Move> = {
  'vertical-flag': {
    ...held,
    pose: (t) => flag(t, { ...straight, roll: 166, side: -28, hands: [0.75, 1.93], leg: () => [0, 0, -3.4], elbow: [-1, 0, -1] }),
  },
  'tuck-flag': {
    ...held,
    yaw: 115, // from the feet's side, where the thighs on the chest show
    pitch: 8,
    pose: (t) => flag(t, { p: -20, bend: 40, head: 12, flex: 40, roll: 90, leg: () => [122, 138, -1] }),
  },
  'one-leg-flag': {
    ...held,
    yaw: 106,
    pose: (t) => flag(t, { ...straight, roll: 90, leg: (s) => (s < 0 ? [0, 0, 0] : [118, 135, 0]) }),
  },
  'straddle-flag': {
    ...held,
    pose: (t) => flag(t, { ...straight, roll: 90, leg: () => [0, 0, 46] }),
  },
  'human-flag': {
    ...held,
    pose: (t) => flag(t, { ...straight, roll: 90, leg: () => [0, 0, -3.4] }),
  },
}
