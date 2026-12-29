// Everything that comes from rolling backwards between straight arms under a bar: the German hang, skin the cat, and the
// back levers, from the tuck to the whole body in one line: held level under the bar face down, the arms behind.
import { pullUpBar } from '../gear.ts'
import { solve } from '../skeleton.ts'
import { type Move, type Pose, type Side, type Skeleton, sides } from '../types.ts'
import { type V, Z, add, at, cos, cross, lean, mul, sin, sub, sum, table } from '../vec.ts'

/** The bar's height; the German hang's is low, so that the toes can go down to the floor. */
const [high, low] = [2.25, 1.88]
/** From the shoulder to the bar, the elbow locked. */
const armLong = 0.624

/** How far ahead the body's weight is, of the bar at x = 0 (the shares as in check.ts). */
function weightAt(k: Skeleton) {
  let x = 0.081 * k.F.D.o[0] + 0.355 * k.B(-0.012, 0.37, 0)[0] + 0.142 * k.B(-0.012, 0.05, 0)[0]
  for (const s of sides) {
    const [arm, fore, wrist, thigh, shin, foot] = (['H', 'F', 'W', 'T', 'K', 'A'] as const).map((n) => k.F[`${n}${s}`].o)
    x += 0.028 * at(arm, fore, 0.436)[0] + 0.016 * at(fore, wrist, 0.43)[0] + 0.006 * wrist[0]
    x += 0.1 * at(thigh, shin, 0.433)[0] + 0.0465 * at(shin, foot, 0.433)[0] + 0.0145 * add(foot, mul(k.shoe[s].ball, 0.5))[0]
  }
  return x
}

type Body = Pick<Pose, 'p' | 'bend' | 'from' | 'head' | 'nod' | 'blade' | 'drop' | 'flex'> & {
  /** How far the hips and the knees are bent, in degrees, and how far the legs are apart. */
  hip: number | ((s: Side) => number)
  knee: number | ((s: Side) => number)
  out?: number
  /** Half the way between the hands. */
  wide?: number
}
const of = (v: number | ((s: Side) => number), s: Side) => (typeof v === 'number' ? v : v(s))

/** A body on straight arms under the bar, wherever it has rolled to: its weight hangs right under the bar. */
function under({ hip, knee, out = 0, wide = 0.2, ...body }: Body, up = high): Pose {
  const bar: V = [0, up, 0]
  const hand = (s: Side): V => [0, up, s * wide]
  const pose: Pose = {
    pel: [0, up - 0.5, 0],
    ...body,
    palm: (s, k) => cross(sub(hand(s), k.sh(s)), Z), // overhand: square to the arm, away from the face in the hang
    axis: () => Z,
    hand,
    // out to the side and back, or up when the arm itself points back
    elbow: (s, k) => sum(mul(k.spine(0.5).r, s), mul(k.spine(0.5).f, -0.4), mul(k.spine(0.5).u, 0.25)),
    leg: (s) => {
      const thigh = body.p + 180 - of(hip, s)
      const aside = (v: V): V => add(mul(v, cos(out)), [0, 0, s * sin(out)])
      return [aside(lean(thigh)), aside(lean(thigh + of(knee, s)))]
    },
    gear: () => pullUpBar(bar, 1.15), // so wide that its posts don't hide the trunk
  }
  // The shoulders shift a little on the ribs as the arms' slope changes: found in a few steps.
  for (let i = 0; i < 7; i++) {
    const k = solve(pose)
    const [x, y, z] = k.sh(1)
    const ahead = x - weightAt(k)
    pose.pel = add(pose.pel, [ahead - x, up - Math.sqrt(armLong ** 2 - ahead ** 2 - (z - wide) ** 2) - y, 0])
  }
  return pose
}

/** As far as the shoulders let the hips sink behind the bar: the back rounded, the legs hanging down behind. */
const german: Body = { p: 28, bend: 47, from: 0.02, head: 62, hip: 6, knee: 14, flex: 50, wide: 0.23 }

/** From the hang (0) with the knees drawn up, back between the arms, past upside down, and down into the German hang (1). */
function rolling(t: number): Body {
  const p = table([0, -6, -35, -85, -140, -195, -245, -290, -322, -332], t)
  const bend = table([0, 10, 34, 52, 58, 62, 58, 48, 48, 47], t)
  return {
    p,
    bend,
    from: 0.02,
    head: p + bend + table([0, 5, 12, 16, 16, 10, 0, -9, -13, -13], t),
    hip: table([4, 50, 108, 130, 134, 134, 130, 112, 55, 6], t),
    knee: table([6, 70, 132, 148, 151, 151, 145, 122, 62, 14], t),
    flex: table([35, 36, 25, 0, -20, -20, 5, 42, 46, 50], t),
    wide: 0.23,
  }
}

const onBar = {
  yaw: 34,
  pitch: 10,
  held: 'the bar',
  touch: { 'hand L': 'pull-up bar', 'hand R': 'pull-up bar' },
} satisfies Partial<Move>
const lever = {
  ...onBar,
  kind: 'hold',
  // the front of the shoulders keeps the arms from being pushed further back, the back holds the trunk level
  main: ['Deltoid, front', 'lats', 'Erector spinae'],
  help: ['chest', 'Biceps, long head', 'Biceps, short head'],
} satisfies Partial<Move>

export const backLevers: Record<string, Move> = {
  'german-hang': {
    ...onBar,
    yaw: 40,
    pitch: 5,
    kind: 'hold',
    stretched: true,
    main: ['Deltoid, front'],
    help: ['chest', 'Biceps, long head', 'Biceps, short head', 'forearms'],
    pose: (t) => ({ ...under(german, low), breath: t }),
  },
  'skin-the-cat': {
    ...onBar,
    kind: 'rep',
    stretched: true,
    seconds: 9,
    keys: 48,
    yaw: 30,
    main: ['lats', 'Trapezius, lower part', 'Rhomboids', 'Deltoid, front', 'Deltoid, rear'],
    help: ['abs', 'chest', 'Biceps, long head', 'Biceps, short head'],
    pose: (t) => under(rolling(t)),
  },
  'tuck-back-lever': {
    ...lever,
    pose: (t) => ({ ...under({ p: 68, bend: 38, head: 84, hip: 126, knee: 138, flex: 45 }), breath: t }),
  },
  'advanced-tuck-back-lever': {
    ...lever,
    pose: (t) => ({ ...under({ p: 90, head: 78, hip: 90, knee: 100, flex: 45 }), breath: t }),
  },
  'straddle-back-lever': {
    ...lever,
    yaw: 20,
    pitch: 28, // from higher up, for how far apart the legs are
    pose: (t) => ({ ...under({ p: 90, head: 78, hip: 0, knee: 0, out: 42, flex: 61 }), breath: t }),
  },
  'back-lever': {
    ...lever,
    pose: (t) => ({ ...under({ p: 90, head: 78, hip: 0, knee: 0, out: -4, flex: 61 }), breath: t }),
  },
}
