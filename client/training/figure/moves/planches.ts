// Planches and the way there, from the lean with the feet on the floor and the frog stand to the whole body level in the
// air: face down on straight arms, the shoulders so far ahead of the hands that the weight is right over them.
import { box, rod } from '../gear.ts'
import { size, solve } from '../skeleton.ts'
import { onBall, wristUp } from '../stance.ts'
import type { Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { type V, X, Y, add, cos, lean, mul, norm, sin, sub, sum } from '../vec.ts'

/**
 * Two low supports to hold on to, as flat hands would bend the wrists back farther than they go in a deep lean: how high
 * their bars are, and how far from the middle.
 */
const bars = { high: 0.2, apart: 0.2 }
const supports = (): Gear[] =>
  ([-1, 1] as Side[]).flatMap((s) => {
    const [part, z] = ['supports', s * bars.apart]
    return [
      rod(part, [-0.17, bars.high, z], [0.17, bars.high, z], 0.018, 'wood'),
      ...[-0.13, 0.13].flatMap((x) => [
        rod(part, [x, 0.02, z], [x, bars.high, z], 0.014, 'wood'),
        box(part, [x, 0.012, z], [0.024, 0.012, 0.09], 'wood', undefined, { r: 0.006 }),
      ]),
    ]
  })

/** From the shoulder to the wrist, the elbow as good as straight. */
const armLong = 0.5485

/** `behind`: how far the hips are behind the hands, so that the body's weight is right over them. */
type Planche = { behind: number; leg: (s: Side) => [V, V] } & Pick<Pose, 'p' | 'bend' | 'from' | 'head' | 'flex'>

/** Held on straight arms, the floor pushed away until the upper back rounds; a planche is what the back and the legs do. */
function planche(t: number, { behind, ...body }: Planche): Pose {
  const hand = (s: Side): V => [0, bars.high, s * bars.apart]
  const pose: Pose = {
    pel: [-behind, bars.high + 0.45, 0],
    from: 0.2,
    ...body,
    blade: 9,
    drop: 0.015,
    breath: t,
    // the heel of the hand on top of the bar, the thumb ahead
    palm: (s) => [0, -0.7, -s * 0.7],
    point: (s) => [-0.35, -0.8, s * 0.5],
    axis: () => X,
    rad: 0.018,
    hand,
    elbow: (s) => [-1, 0, s * 0.5],
    gear: supports,
  }
  // As high as the straight arms hold the shoulders.
  for (let i = 0; i < 4; i++) {
    const k = solve(pose)
    const [from, to] = [k.F.W1.o, k.sh(1)]
    pose.pel = add(pose.pel, [0, from[1] + Math.sqrt(armLong ** 2 - (to[0] - from[0]) ** 2 - (to[2] - from[2]) ** 2) - to[1], 0])
  }
  return pose
}
/** Straight back from the hips. */
const level = lean(-90)
/** The back flat and level but for the round between the shoulder blades, the eyes on the floor a little ahead. */
const flat = { p: 88, bend: 8, head: 80 }

const held = {
  kind: 'hold',
  yaw: 38,
  pitch: 4,
  main: ['Deltoid, front', 'chest'],
  help: ['abs', 'obliques', 'biceps'],
  touch: { 'hand L': 'supports', 'hand R': 'supports' },
} satisfies Partial<Move>

/** Flat hands on the floor, the fingers a little out; the heels of the hands lifted by so many degrees over the fingers. */
const onFloor = (out: number, heel = 0): Pick<Pose, 'grip' | 'palm' | 'point' | 'hand' | 'fingers'> => ({
  grip: 'flat',
  palm: () => mul(Y, -1),
  point: (s) => [cos(heel) * cos(out), -sin(heel), s * cos(heel) * sin(out)],
  hand: (s) => [0, wristUp + 0.08 * sin(heel), s * 0.2],
  fingers: [-heel, 0, 0],
})

/**
 * The lean: how far the shoulders are ahead of the wrists, and where the balls of the feet are. The heels of the hands
 * come up a little, which is what spares the wrists here.
 */
const forward = { shoulders: 0.235, feet: -1.079 }
function leaning(t: number): Pose {
  const foot = (s: Side) => onBall(s, [forward.feet, 0, s * 0.07], 82)
  const pose: Pose = {
    pel: [-0.25, 0.4, 0],
    p: 74,
    from: 0.2,
    bend: 14,
    head: 70,
    blade: 9,
    drop: 0.01,
    breath: t,
    ...onFloor(32, 16),
    elbow: (s) => [-1, 0, s * 0.3],
    foot,
    knee: () => mul(Y, -1),
    gear: () => [],
  }
  // The shoulders as high as the straight arms hold them, the hips in line between them and the feet.
  const { ankle } = foot(1)
  for (let i = 0; i < 6; i++) {
    const k = solve(pose)
    const [from, to] = [k.F.W1.o, k.sh(1)]
    const high = from[1] + Math.sqrt(armLong ** 2 - forward.shoulders ** 2 - (to[2] - from[2]) ** 2)
    pose.p += 100 * (to[1] - high)
    pose.pel = add([ankle[0], ankle[1], 0], mul(lean(pose.p), 0.8586))
  }
  return pose
}

/** The frog stand: hips over the elbows, the knees on the outside of the upper arms, just above the elbows. */
function frog(t: number): Pose {
  const knee = (s: Side, k: Skeleton) => {
    const [elbow, shoulder] = [k.F[`F${s}`].o, k.F[`H${s}`].o]
    return sum(elbow, mul(norm(sub(shoulder, elbow)), 0.085), [-0.035, 0.02, s * 0.085])
  }
  return {
    pel: [-0.164, 0.652, 0],
    p: 98,
    bend: 35,
    head: 84,
    blade: 6,
    breath: t,
    ...onFloor(7),
    elbow: (s) => [-1, 0.2, s * 0.35],
    leg: (s, k) => [sub(knee(s, k), add(k.o.pel, [0, 0, s * size.hip])), [-1, 0.1, -s * 0.35]],
    flex: 50,
    gear: () => [box('cushion', [0.46, 0.045, 0], [0.19, 0.045, 0.24], 'pad', undefined, { r: 0.03 })],
  }
}

export const planches: Record<string, Move> = {
  'planche-lean': {
    ...held,
    touch: { 'hand L': 'floor', 'hand R': 'floor', 'ball L': 'floor', 'ball R': 'floor', 'toes L': 'floor', 'toes R': 'floor' },
    pose: leaning,
  },
  'frog-stand': {
    ...held,
    pitch: 10,
    main: ['Deltoid, front', 'Deltoid, side'],
    help: ['triceps', 'abs', 'obliques', 'forearms'],
    touch: { 'hand L': 'floor', 'hand R': 'floor', 'knee L': 'upper arm L', 'knee R': 'upper arm R' },
    pose: frog,
  },
  'tuck-planche': {
    ...held,
    pose: (t) =>
      planche(t, {
        behind: 0.236,
        // the back rounded, the knees at the chest, between the arms
        p: 74,
        bend: 34,
        from: 0.04,
        head: 82,
        leg: (s) => [add(lean(139), [0, 0, -s * 0.02]), lean(287)],
        flex: 45,
      }),
  },
  'advanced-tuck-planche': {
    ...held,
    pose: (t) => planche(t, { ...flat, behind: 0.182, leg: () => [lean(180), lean(-82)], flex: 45 }),
  },
  'straddle-planche': {
    ...held,
    // from higher up, for how far apart the legs are
    yaw: 30,
    pitch: 22,
    pose: (t) => {
      const out = (s: Side): V => [-cos(42), 0, s * sin(42)]
      return planche(t, { ...flat, behind: 0.121, leg: (s) => [out(s), out(s)], flex: 61 })
    },
  },
  planche: {
    ...held,
    pose: (t) => {
      const together = (s: Side): V => add(level, [0, 0, -s * 0.07])
      return planche(t, { ...flat, behind: 0.088, leg: (s) => [together(s), together(s)], flex: 61 })
    },
  },
}
