// Dragon flags, from the tuck to the whole body in one line, and two more for the whole front of the trunk: toes to the bar
// and the rollout from standing.
import { bench, pullUpBar } from '../gear.ts'
import { girth } from '../skeleton.ts'
import { plant } from '../stance.ts'
import type { Move, Pose, Side } from '../types.ts'
import { type V, X, Z, add, cos, front, glide, lean, mix, mul, sin, smooth, sub, table } from '../vec.ts'
import { abWheel } from './brace.ts'
import { spineTo } from './core.ts'

const barAt = 2.24

const benchTop = 0.44
/** The bench's end behind the head, which the hands hold; the shoulder blades lie at x = 0. */
const edge = -0.4
/** How far a hip and a knee are bent, in degrees. */
type Fold = [hip: number, knee: number]
const long: Fold = [0, 0]
const tucked: Fold = [116, 134]

/**
 * On the shoulders and the upper back on a bench, the hands holding its edge behind the head: the trunk `up` degrees above
 * level, straight up to the shoulder blades. Only the round of the upper back rolls on the bench; the head just lies there.
 */
function flag(up: number, fold: (s: Side) => Fold): Pose {
  const p = -90 - up
  const [from, blades] = [0.2, 0.47]
  const bend = 0.66 * up // the upper back's own round: it keeps the weight off the neck
  // the lowest point of the back's surface lies on the bench
  const behind = (y: number, by: number) => sub(spineTo(p, bend, y, from), mul(front(p + bend * smooth((y - from) / 0.3)), by))[1]
  const under = (y: number) => {
    const [half, , middle] = girth(y)
    return behind(y, half - middle)
  }
  const lowest = Math.min(...Array.from({ length: 18 }, (_, i) => under(0.18 + i * 0.02)))
  const pel: V = [-spineTo(p, bend, blades, from)[0], benchTop + 0.013 - lowest, 0]
  const head = -89
  return {
    pel,
    p,
    bend,
    from,
    head,
    // the chin comes to the chest as far as the back of the head stays where it lies
    nod: benchTop + 0.09 - (pel[1] + behind(0.585, 0.012)) - 0.112 * lean(head)[1],
    grip: 'flat',
    // the heels of the hands on the end of the pad, the fingers hooked under it
    palm: () => X,
    point: () => [0.05, -1, 0],
    fingers: [84, 8, 4],
    hand: (s) => [edge - 0.022, benchTop - 0.001, s * 0.095],
    elbow: (s) => [-0.1, 1, s * 0.35],
    leg(s) {
      const [hip, knee] = fold(s)
      const inward: V = [0, 0, -s * mix(0.045, 0.02, hip / tucked[0])]
      return [add(lean(p + 180 - hip), inward), add(lean(p + 180 - hip + knee), inward)]
    },
    flex: (s) => mix(50, 35, fold(s)[0] / tucked[0]),
    gear: () => bench([edge + 0.6, 0, 0], { top: benchTop }),
  }
}
const onBench = {
  yaw: 24,
  pitch: 12,
  main: ['abs', 'obliques'],
  help: ['lats'],
  held: 'the edge of the bench behind the head, which the hands pull up on',
  touch: { 'upper back': 'bench', head: 'bench', 'hand L': 'bench', 'hand R': 'bench' },
} satisfies Partial<Move>
/** From steep, on the shoulders, down to where the hips all but touch. */
const lowered = (t: number) => mix(64, 8, t)

const wheel = 0.095

export const dragonflags: Record<string, Move> = {
  'toes-to-bar': {
    kind: 'lift',
    yaw: 32,
    frame: { at: [0.14, 1.19, 0], size: 2.45 }, // from the toes to the bar, not to the feet of the stand
    held: 'the bar',
    main: ['abs', 'obliques'],
    help: [],
    touch: { 'hand L': 'pull-up bar', 'hand R': 'pull-up bar', 'toes L': [['pull-up bar', 1, 1]], 'toes R': [['pull-up bar', 1, 1]] },
    pose(t) {
      // the legs come up first, the pelvis rolls after them; the shoulders go back just so far that the weight stays under the bar
      const p = table([2, -13, -28, -44, -62], t)
      const bend = table([0, 10, 21, 34, 48], t)
      const x = table([0.012, -0.118, -0.183, -0.17, -0.1045], t)
      const shoulder: V = [x, barAt - 0.02 - Math.sqrt(0.62 ** 2 - x * x), 0]
      const thigh = mix(178, -11.9, t)
      const knee = 18 * smooth(t * 1.2)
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
        leg: (s) => [add(lean(thigh), [0, 0, -s * 0.045]), add(lean(thigh + knee), [0, 0, -s * 0.045])],
        flex: 35,
        gear: () => pullUpBar([0, barAt, 0], 0.75),
      }
    },
  },
  'standing-ab-wheel-rollout': {
    kind: 'rep',
    yaw: 24,
    pitch: 10,
    frame: { at: [0.95, 0.5, 0], size: 2.05 }, // the start, by the feet, and all of the way out
    main: ['abs', 'obliques'],
    help: [],
    touch: { 'ball L': 'floor', 'ball R': 'floor', 'hand L': 'ab wheel', 'hand R': 'ab wheel' },
    pose(t) {
      // Hips and shoulders open together, the hips a little higher than the line until the end: so they lead the way back.
      const legs = mix(-8, 85, t)
      const p = table([103.5, 104.5, 98, 87, 80], t)
      const bend = table([17, 16, 12, 8, 4], t)
      const foot = (s: Side) => plant(s, [0, 0, s * 0.1], { heel: table([0, 4, 24, 50, 74], t) })
      const { ankle } = foot(1)
      const leg = mix(0.846, 0.857, smooth(t * 2))
      const pel: V = [ankle[0] + leg * sin(legs), ankle[1] + leg * cos(legs), 0]
      // the arms stay long: the wheel is as far ahead of the shoulders as they reach at that height
      // (at least 10 cm: the shoulder is asked for before its blade has followed the arm, when it is still too high)
      const ahead = (shoulder: V) => Math.sqrt(Math.max(0.01, 0.619 ** 2 - (shoulder[1] - wheel) ** 2))
      return {
        pel,
        p,
        bend,
        head: p + bend + 4,
        palm: (s, k) => [wheel - k.sh(s)[1], -ahead(k.sh(s)), 0],
        axis: () => Z,
        hand: (s, k) => [k.sh(s)[0] + ahead(k.sh(s)), wheel, s * 0.1],
        elbow: (s) => [-0.3, 0.6, s],
        foot,
        knee: () => X,
        gear: (k) => abWheel([k.hands[1][0], wheel, 0], (k.hands[1][0] / wheel) * (180 / Math.PI)),
      }
    },
  },
  'tuck-dragon-flag': { ...onBench, kind: 'rep', pose: (t) => flag(lowered(t), () => tucked) },
  'one-leg-dragon-flag': { ...onBench, kind: 'rep', one: 1, pose: (t) => flag(lowered(t), (s) => (s > 0 ? long : tucked)) },
  'negative-dragon-flag': {
    ...onBench,
    kind: 'loop',
    seconds: 8.5, // five of them on the way down
    keys: 64,
    touch: { ...onBench.touch, hips: [['bench', 0.62, 0.65]] },
    pose(t) {
      const up = mix(64, 3, glide(t, 0.02, 0.62)) + 61 * smooth((t - 0.72) / 0.2)
      // back up the easy way: the knees to the chest, a roll onto the shoulders, and the legs stretched out up there
      const bent = smooth((t - 0.64) / 0.16) - smooth((t - 0.85) / 0.15)
      return flag(up, () => [tucked[0] * bent, tucked[1] * bent])
    },
  },
  'dragon-flag': { ...onBench, kind: 'rep', pose: (t) => flag(lowered(t), () => long) },
}
