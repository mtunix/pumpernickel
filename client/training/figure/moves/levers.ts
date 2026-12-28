// Front levers, from the tuck to the whole body in one line: held level under the bar on straight arms, face up.
import { pullUpBar } from '../gear.ts'
import { solve } from '../skeleton.ts'
import type { Move, Pose, Side } from '../types.ts'
import { type V, Z, add, cos, cross, lean, sin, sub } from '../vec.ts'

const bar: V = [0, 2.25, 0]
/** Half the way between the hands, a little more than the shoulders'; and from the shoulder to the bar, the elbow locked. */
const wide = 0.2
const armLong = 0.624

/** `ahead`: how far the hips are on the feet's side of the bar, so that the body's weight hangs right under it. */
type Lever = { ahead: number; leg: (s: Side) => [V, V] } & Pick<Pose, 'p' | 'bend' | 'head' | 'flex'>

/** Hanging face up from straight arms, the shoulders pulled down and level with the hips; a lever is what the back and the legs do. */
function lever(t: number, { ahead, ...body }: Lever): Pose {
  const hand = (s: Side): V => [bar[0], bar[1], s * wide]
  const pose: Pose = {
    pel: [ahead, bar[1] - 0.5, 0],
    ...body,
    blade: -6,
    drop: 0.028,
    breath: t,
    palm: (s, k) => cross(sub(hand(s), k.sh(s)), Z), // overhand: square to the arm, away from the face
    axis: () => Z,
    hand,
    elbow: (s) => [-0.4, 0, s],
    gear: () => pullUpBar(bar, 1.15), // so wide that its posts don't hide the trunk
  }
  // As high as the straight arms hold the shoulders, which shift a little on the ribs as the arms' slope changes.
  for (let i = 0; i < 3; i++) {
    const [x, y, z] = solve(pose).sh(1)
    const height = bar[1] - Math.sqrt(armLong ** 2 - (x - bar[0]) ** 2 - (z - wide) ** 2)
    pose.pel = add(pose.pel, [0, height - y, 0])
  }
  return pose
}
const level = lean(90)
/** The back flat and level, the head in line with it but for the chin, which is tucked in a little. */
const flat = { p: -90, head: -80 }

const held = {
  kind: 'hold',
  yaw: 34,
  pitch: 14,
  main: ['lats', 'abs'],
  help: ['Trapezius, lower part', 'Rhomboids', 'obliques'],
  held: 'the bar',
  touch: { 'hand L': 'pull-up bar', 'hand R': 'pull-up bar' },
} satisfies Partial<Move>

export const levers: Record<string, Move> = {
  'tuck-front-lever': {
    ...held,
    pose: (t) =>
      lever(t, {
        ahead: 0.255,
        // the back rounded, the knees at the chest, between the arms
        p: -106,
        bend: 34,
        head: -62,
        leg: (s) => [add(lean(-41), [0, 0, -s * 0.02]), lean(107)],
        flex: 45,
      }),
  },
  'advanced-tuck-front-lever': {
    ...held,
    pose: (t) => lever(t, { ...flat, ahead: 0.2, leg: () => [lean(0), lean(108)], flex: 45 }),
  },
  'one-leg-front-lever': {
    ...held,
    pose: (t) => lever(t, { ...flat, ahead: 0.177, leg: (s) => (s > 0 ? [level, level] : [lean(-34), lean(114)]), flex: 60 }),
  },
  'straddle-front-lever': {
    ...held,
    pitch: 18, // from higher up, for how far apart the legs are
    pose: (t) => {
      const out = (s: Side): V => [cos(42), 0, s * sin(42)]
      return lever(t, { ...flat, ahead: 0.135, leg: (s) => [out(s), out(s)], flex: 61 })
    },
  },
  'front-lever': {
    ...held,
    pose: (t) => {
      const together = (s: Side): V => [1, 0, -s * 0.07]
      return lever(t, { ...flat, ahead: 0.103, leg: (s) => [together(s), together(s)], flex: 61 })
    },
  },
}
