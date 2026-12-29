// Rows hanging under a bar in a rack that are harder than the inverted row: feet up, over to one hand, on one arm.
import { barbell, box, disc, rod, step } from '../gear.ts'
import { shoeOf, size } from '../skeleton.ts'
import { plant } from '../stance.ts'
import { type Gear, type Move, type Pose, type Side, type Skeleton, sides } from '../types.ts'
import { type V, X, Z, add, cos, front, lean, mix, mul, norm, reject, sin, smooth, sub, sum } from '../vec.ts'
import { together } from './rows.ts'

const back = ['lats', 'Rhomboids', 'Trapezius, middle part', 'Trapezius, lower part']
const benders = ['Biceps, long head', 'Biceps, short head', 'Brachialis']
const trunk = ['Rectus abdominis', 'External oblique']

type Line = {
  /** The feet pointed away by so many degrees. */
  pointed?: number
  /** What the heels lie on. */
  on?: number
  /** The whole line swung about the heels, the head to its right, in degrees. */
  over?: number
  /** Half of what is between the feet. */
  apart?: number
}
/** One line from heels to head, `rise` degrees above level, turning about the heels at x = 0. */
function oneLine(rise: number, { pointed = 0, on = 0, over = 0, apart = 0.095 }: Line = {}) {
  const p = rise - 90
  // (ahead and up in the body's own plane, turned with it)
  const swung = (v: V): V => [v[0] * cos(over), v[1], -v[0] * sin(over)]
  const [up, out] = [swung(lean(p)), swung(front(p))]
  const across: V = [sin(over), 0, cos(over)]
  const toes = add(mul(out, cos(pointed)), mul(up, -sin(pointed)))
  const sole = add(mul(up, -cos(pointed)), mul(out, -sin(pointed)))
  const ankle = sum([0, on + 0.017, 0], mul(toes, 0.052), mul(sole, -0.061))
  const pel = add(ankle, mul(up, 0.857))
  const body: Pick<Pose, 'pel' | 'p' | 'turn' | 'head' | 'foot' | 'knee'> = {
    pel,
    p,
    turn: -over,
    head: p + 2,
    foot: (s) => ({ ankle: add(ankle, mul(across, s * apart)), ...shoeOf(toes, sole) }),
    knee: () => out,
  }
  /** A point of the trunk as it is in this line: x ahead of the spine, y above the hips. */
  const at = (x: number, y: number): V => sum(pel, mul(up, y), mul(out, x))
  return { body, at }
}

/** Two uprights so far from the middle, with hooks that hold the bar. */
function rack(bar: V, half = 0.5): Gear[] {
  return sides.flatMap((s) => [
    rod('rack', [bar[0] + 0.05, 0.03, s * half], [bar[0] + 0.05, bar[1] + 0.28, s * half], 0.024),
    box('rack', [bar[0] + 0.05, 0.015, s * half], [0.3, 0.015, 0.03]),
    box('rack', add(bar, [0.005, -0.019, s * half]), [0.035, 0.005, 0.02]),
    box('rack', add(bar, [-0.026, -0.005, s * half]), [0.004, 0.016, 0.02]),
  ])
}

/** The empty barbell as wide between its sleeves as a real one, for hands far apart. */
function wideBar(bar: V): Gear[] {
  const at = (z: number): V => [bar[0], bar[1], z]
  return [
    rod('barbell', at(-0.665), at(0.665), 0.014, 'metal', { kg: 20 }),
    ...sides.flatMap((s) => [rod('barbell', at(s * 0.665), at(s * 0.98), 0.0245), disc('barbell', at(s * 0.668), Z, 0.034, 0.008, 'metal')]),
  ]
}

const underBar = { palm: () => X, axis: () => Z } satisfies Partial<Pose>

export const barRows: Record<string, Move> = {
  'elevated-row': {
    kind: 'lift',
    yaw: -28,
    pitch: 5,
    main: back,
    help: benders,
    held: 'the bar in the rack',
    touch: { 'heel L': 'box', 'heel R': 'box', 'hand L': 'barbell', 'hand R': 'barbell', chest: [['barbell', 1, 1]] },
    pose(t) {
      const top = 0.42
      const pointed = (t: number) => mix(12, 0, t)
      const bar = oneLine(21.5, { pointed: pointed(1), on: top }).at(0.139, 0.42)
      return {
        ...oneLine(mix(0.3, 21.5, t), { pointed: pointed(t), on: top }).body,
        ...underBar,
        blade: together(t),
        hand: (s) => add(bar, [0, 0, s * 0.29]),
        elbow: (s) => [0.2, -1, s * 0.4],
        gear: () => [...barbell(bar, { plate: 0 }), ...rack(bar), ...step([0.13, 0, 0], top, [0.2, 0.28], 'box')],
      }
    },
  },

  'archer-row': {
    kind: 'lift',
    yaw: -62,
    pitch: 8,
    main: back,
    help: benders,
    one: 1,
    held: 'the bar in the rack',
    touch: { 'heel L': 'floor', 'heel R': 'floor', 'hand L': 'barbell', 'hand R': 'barbell', chest: [['barbell', 1, 1]] },
    pose(t) {
      const wide = 0.39
      const [rise, over] = [34, 10]
      const pointed = (t: number) => mix(22, -5, t)
      const end = { pointed: pointed(1), over }
      const bar: V = [oneLine(rise, end).at(0.147, 0.42)[0], oneLine(rise, end).at(0.147, 0.42)[1], 0]
      /** The long arm's hand on the bar: it keeps some of its angle to it, as the arm comes to lie along the bar. */
      const long = (k: Skeleton): V => norm([(bar[0] - k.sh(-1)[0]) / 0.6, cos(mix(24, 50, t)), -sin(mix(24, 50, t))])
      return {
        ...oneLine(mix(14.6, rise, t), { pointed: pointed(t), over: over * (1 - (1 - t) ** 1.6) }).body,
        ...underBar,
        blade: (s) => (s > 0 ? together(t) : mix(5, -6, t)),
        point: (s, k) => (s > 0 ? undefined : long(k)),
        hand: (s, k) => {
          if (s > 0) return add(bar, [0, 0, wide])
          // the other arm stays long, so its hand slides out as the body goes away from it
          const along = long(k)
          const wrist = sum(bar, mul(along, -size.palm), mul(norm(reject(X, along)), -0.02))
          const [x, y] = sub(wrist, k.sh(-1))
          const armLong = 0.546
          return [bar[0], bar[1], k.sh(-1)[2] - Math.sqrt(armLong ** 2 - x * x - y * y) - wrist[2]]
        },
        elbow: (s) => (s > 0 ? [0.3, -1, 0.25] : [0.2, -1, -0.2]),
        gear: () => [...wideBar(bar), ...rack(bar, 0.63)],
      }
    },
  },

  'one-arm-row': {
    kind: 'lift',
    yaw: -28,
    pitch: 6,
    main: back,
    help: [...benders, ...trunk],
    one: 1,
    held: 'the bar in the rack',
    touch: {
      'ball L': 'floor',
      'ball R': 'floor',
      'heel L': 'floor',
      'heel R': 'floor',
      'hand R': 'barbell',
      'hand L': 'belly',
    },
    pose(t) {
      // the soles stay flat: the knees are a little bent, and from them to the head it is one line that turns about the ankles
      const bent = 35
      const apart = 0.27
      const line = (t: number) => {
        const shin = mix(37, 60, t) // above level
        const p = shin - bent - 90
        const long = Math.sqrt(size.shin ** 2 - 0.13 ** 2)
        const thigh = Math.sqrt(size.thigh ** 2 - 0.05 ** 2)
        const pel = sum([0, 0.073, 0], mul(lean(shin - 90), long), mul(lean(p), thigh))
        return { p, pel, at: (x: number, y: number): V => sum(pel, mul(lean(p), y), mul(front(p), x)) }
      }
      const { p, pel } = line(t)
      const bar = line(1).at(0.165, 0.4)
      const free = (s: Side) => s < 0
      return {
        pel,
        p,
        head: p + 2,
        twist: mix(-9, -5, t),
        look: 0,
        blade: (s) => (s > 0 ? mix(6, -17, smooth(t)) : 0),
        grip: (s) => (free(s) ? 'flat' : 'bar'),
        palm: (s, k) => (free(s) ? mul(k.spine(0.12).f, -1) : X),
        point: (s, k) => (free(s) ? norm(add(k.spine(0.12).r, mul(k.spine(0.12).u, -0.15))) : undefined),
        axis: (s) => (free(s) ? undefined : Z),
        hand: (s, k) => (free(s) ? k.B(0.105, 0.15, -0.075) : add(bar, [0, 0, 0.17])),
        elbow: (s, k) => (free(s) ? sum(mul(k.spine(0.3).r, -1), mul(k.spine(0.3).f, -0.2)) : [0.25, -1, 0.3]),
        foot: (s) => plant(s, [0, 0, s * apart], { out: 12 }),
        knee: (s) => [0.6, 1, s * 0.25],
        gear: () => [...barbell(bar, { plate: 0 }), ...rack(bar, 0.5)],
      }
    },
  },
}
