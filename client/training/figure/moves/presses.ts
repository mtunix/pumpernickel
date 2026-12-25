import { adjustableBench, arc, band, barbell, box, disc, dumbbell, line, rod, step, wall, weightStack } from '../gear.ts'
import { plant, wristUp } from '../stance.ts'
import type { Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { type V, Z, add, cos, front, lean, mix, mul, norm, sin, smooth, sum } from '../vec.ts'

const feetFlat: Move['touch'] = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' }
const onHands: Move['touch'] = { 'hand L': 'floor', 'hand R': 'floor' }

const dumbbells = (k: Skeleton): Gear[] => ([-1, 1] as const).flatMap((s, i) => dumbbell(k.hands[i], k.hold[s].axis))

/** Two ends of a band folded into the fists, and the band from there round under both feet, whose middles are at x, ± z. */
function bandUnderFeet(k: Skeleton, x: number, z: number, slack: number): Gear[] {
  const ends = ([-1, 1] as const).map((s, i) => {
    const out = mul(k.hold[s].axis, Math.sign(k.hold[s].axis[2] * s) || 1)
    const fold = (from: number, to: number) => rod('fold', add(k.hands[i], mul(out, from)), add(k.hands[i], mul(out, to)), 0.0115, 'band', { joins: ['band'] })
    return { gear: fold(-0.056, 0.05), leaves: add(k.hands[i], mul(out, 0.05)) }
  })
  const under = (s: Side): V[] => [
    [x, 0.012, s * (z + 0.052)],
    [x, 0.003, s * (z + 0.04)],
  ]
  return [
    ...ends.map((end) => end.gear),
    band([ends[0].leaves, ...under(-1), ...under(1).reverse(), ends[1].leaves], slack, { across: [1, 0, 0], joins: ['fold'] }),
  ]
}

/**
 * A shoulder press machine: a seat with a steep back, and behind it a shaft whose two levers carry the handles past the
 * head. On the shaft sits a wheel that winds up the cable to the weights as the levers rise. `angle`: how far the
 * levers are above level.
 */
const shaft: V = [-0.55, 1.31, 0]
const leverLength = 0.652
const [leverLow, leverHigh] = [-20.7, 37.5]
const handleAt = (angle: number, s: Side): V => [shaft[0] + leverLength * cos(angle), shaft[1] + leverLength * sin(angle), s * 0.31]
function pressMachine(angle: number, seat: number, back: { c: V; lean: number }): Gear[] {
  const wheel = 0.12
  const lift = 0.004 + (wheel * (angle - leverLow) * Math.PI) / 180
  const roller: V = [shaft[0] - wheel - 0.055, 1.66, 0]
  const stack = weightStack([roller[0] - 0.055, 0, 0], lift, { height: 1.72, part: 'frame' })
  const parts = [...stack.gear]
  for (const s of [-1, 1]) {
    const end = handleAt(angle, s as Side)
    const side = (p: V, z: number): V => [p[0], p[1], s * z]
    parts.push(
      rod('lever', side(shaft, 0.43), side(end, 0.43), 0.019, 'metal'),
      rod('lever', side(end, 0.44), side(end, 0.24), 0.0145, 'metal'),
      rod('frame', [shaft[0], 0.04, s * 0.27], [shaft[0], 1.38, s * 0.27], 0.022, 'metal', { joins: ['lever'] }),
      rod('frame', [shaft[0], 1.38, s * 0.27], [roller[0], 1.72, s * 0.17], 0.018),
      rod('frame', [roller[0], 0.04, s * 0.17], [roller[0], 1.72, s * 0.17], 0.018),
      box('frame', [-0.36, 0.02, s * 0.27], [0.5, 0.02, 0.025]),
    )
  }
  const over = arc([roller[0] - 0.055, roller[1], 0], roller, Z, -180, 12)
  const round = arc([shaft[0] - wheel, shaft[1], 0], shaft, Z, 25 + angle - leverLow, 8)
  parts.push(
    rod('lever', [shaft[0], shaft[1], -0.44], [shaft[0], shaft[1], 0.44], 0.016),
    disc('lever', shaft, Z, wheel - 0.003, 0.011, 'plate', { joins: ['cable'] }),
    disc('pulley', roller, Z, 0.052, 0.01, 'plate', { joins: ['cable', 'frame'] }),
    rod('frame', [roller[0], roller[1], -0.17], [roller[0], roller[1], 0.17], 0.01, 'metal', { joins: ['pulley', 'cable'] }),
    box('frame', [roller[0], 1.73, 0], [0.09, 0.02, 0.19], 'metal'),
    line('cable', [stack.top, ...over, ...round], 0.0042, 'cable', { taut: true, joins: ['pulley', 'lever', 'stack', 'frame'] }),
    // the seat and its back, on a post, tied to the frame behind
    box('seat', [0.03, seat - 0.03, 0], [0.2, 0.03, 0.18], 'pad', undefined, { r: 0.012 }),
    box('seat', back.c, [0.03, 0.32, 0.15], 'pad', [front(back.lean), lean(back.lean), Z], { r: 0.012 }),
    rod('seat', [0.03, seat - 0.05, 0], [0.03, 0.03, 0], 0.026, 'metal', { joins: ['frame'] }),
    box('seat', [-0.27, 0.02, 0], [0.34, 0.02, 0.03], 'metal', undefined, { joins: ['frame'] }),
    rod('frame', [shaft[0], 0.62, -0.27], [shaft[0], 0.62, 0.27], 0.016),
    rod('seat', [shaft[0], 0.62, 0], add(back.c, sum(mul(front(back.lean), -0.03), mul(lean(back.lean), -0.17))), 0.018, 'metal', { joins: ['frame'] }),
    box('frame', [roller[0], 0.02, 0], [0.09, 0.02, 0.27], 'metal'),
  )
  return parts
}

/**
 * A pike push-up with the feet `on` so high: the legs stay straight and swing over the balls of the feet (`legs`: their
 * lean ahead), so the head comes down in front of the hands, which are at x.
 */
function pike(t: number, { on, legs, p, head, heel, hands }: Record<'legs' | 'p' | 'head' | 'heel', [number, number]> & { on: number; hands: number }): Pose {
  const foot = (s: Side) => plant(s, [-0.1, on, s * 0.09], { heel: mix(...heel, t) })
  const [x, y] = foot(1).ankle
  const leg = mix(...legs, t)
  return {
    pel: [x + 0.857 * sin(leg), y + 0.857 * cos(leg), 0],
    p: mix(...p, t),
    head: mix(...head, t),
    grip: 'flat',
    palm: () => [0, -1, 0],
    point: (s) => [1, 0, s * 0.12],
    hand: (s) => [hands, wristUp, s * 0.25],
    elbow: (s) => [-1, 0.3, s * 0.75],
    foot,
    knee: () => [1, -1, 0],
    gear: () => (on ? step([-0.09, 0, 0], on, [0.2, 0.25]) : []),
  }
}

export const presses: Record<string, Move> = {
  'overhead-press': {
    kind: 'lift',
    yaw: 40,
    keys: 16,
    main: ['Deltoid, front', 'Deltoid, side'],
    help: ['triceps'],
    touch: { ...feetFlat, 'shoulder L': [['barbell', 0, 0]], 'shoulder R': [['barbell', 0, 0]] },
    pose(t) {
      // The bar goes straight up over the middle of the foot; the body moves round it: the front
      // of the shoulders under it at first, chest and head back while it passes, and through under it at the top.
      const through = smooth((t - 0.45) / 0.55)
      const passing = smooth(t / 0.3)
      const x = mix(0.078, 0.061, passing)
      const wrist = mix(-35, -8, smooth(t / 0.6))
      return {
        pel: [mix(0.045, 0.012, through), mix(0.928, 0.931, through), 0],
        p: mix(mix(-5, -8.5, passing), 3, through),
        head: mix(mix(-9, -13, passing), 8, through),
        nod: mix(-0.004, 0.03, through),
        blade: mix(6, 2, passing),
        drop: mix(-0.008, -0.015, through),
        // the wrists a little back, so the bar is over the forearms
        palm: () => front(wrist),
        point: () => lean(wrist),
        axis: () => Z,
        hand: (s) => [x, mix(1.458, 2.103, t), s * 0.295],
        elbow: (s) => [mix(0.35, 0.3, t), mix(-1, -0.1, t), s * mix(0.12, 0.9, smooth(t / 0.5))],
        foot: (s) => plant(s, [0, 0, s * 0.13], { out: 10 }),
        knee: () => [1, 0, 0],
        gear: (k) => barbell([x, k.hands[1][1], 0], { plate: 0.2, kg: 50 }),
      }
    },
  },
  'dumbbell-shoulder-press': {
    kind: 'lift',
    yaw: 48,
    keys: 16,
    main: ['Deltoid, front', 'Deltoid, side'],
    help: ['triceps'],
    touch: feetFlat,
    pose(t) {
      return {
        pel: [0.012, 0.926, 0],
        p: 0,
        head: 0,
        blade: -2,
        palm: () => [1, 0, 0],
        // the outer ends a touch lower at the ears, level at the top
        axis: (s) => norm([0, mix(-0.12, 0, t), s]),
        hand: (s) => [mix(0.04, 0.02, t), mix(1.5, 2.088, t), s * mix(0.37, 0.24, smooth(t))],
        elbow: (s) => [0.35, -1, s * 0.8],
        foot: (s) => plant(s, [0, 0, s * 0.15], { out: 12 }),
        knee: (s) => [1, 0, s * 0.15],
        gear: dumbbells,
      }
    },
  },
  'arnold-press': {
    kind: 'lift',
    yaw: 40,
    keys: 20,
    main: ['Deltoid, front', 'Deltoid, side'],
    help: ['triceps'],
    touch: { ...feetFlat, hips: 'bench', 'upper back': 'bench' },
    pose(t) {
      // the palms turn evenly over the whole way: from facing the face, by way of facing each other, to facing ahead
      const turned = mix(0, 176, t)
      return {
        pel: [0.012, 0.588, 0],
        p: -11,
        head: -2,
        blade: mix(3, -2, t),
        palm: (s) => [-cos(turned), 0, -s * sin(turned)],
        axis: (s) => [-sin(turned), 0, s * cos(turned)],
        hand: (s, k) => add(k.B(-0.012, 0.488, 0), [mix(0.23, 0.04, smooth(t)), mix(0.08, 0.66, t), s * (mix(0.2, 0.23, t) + 0.1 * Math.sin(Math.PI * t))]),
        elbow: (s) => [mix(1, 0.15, t), -1, s * mix(0.1, 1, smooth(t))],
        foot: (s) => plant(s, [0.43, 0, s * 0.2], { out: 10 }),
        knee: (s) => [1, 1, s * 0.2],
        gear: (k) => [...adjustableBench([0.08, 0.46, 0], 80), ...dumbbells(k)],
      }
    },
  },
  'machine-shoulder-press': {
    kind: 'lift',
    yaw: 44,
    pitch: 10,
    keys: 16,
    main: ['Deltoid, front', 'Deltoid, side'],
    help: ['triceps'],
    touch: { ...feetFlat, hips: 'seat', 'upper back': 'seat' },
    pose(t) {
      const angle = mix(leverLow, leverHigh, t)
      const p = -9
      return {
        pel: [0, 0.587, 0],
        p,
        head: -2,
        blade: -3,
        palm: () => [1, 0, 0],
        axis: () => Z,
        hand: (s) => handleAt(angle, s),
        elbow: (s) => [mix(0.95, 0.2, t), -1, s * mix(1.1, 0.5, t)],
        foot: (s) => plant(s, [0.44, 0, s * 0.2], { out: 10 }),
        knee: (s) => [1, 1, s * 0.2],
        gear: (k) => pressMachine(angle, 0.46, { c: add(k.B(0, 0.4, 0), mul(front(p), -0.13)), lean: p }),
      }
    },
  },
  'band-overhead-press': {
    kind: 'lift',
    yaw: 44,
    keys: 16,
    main: ['Deltoid, front', 'Deltoid, side'],
    help: ['triceps'],
    touch: { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' },
    pose(t) {
      // The band runs up in front of the arms, so the elbows stay a little behind it all the way, and the fists turn their
      // outer ends, where it leaves them, slightly ahead.
      const tip = mix(20, 14, t)
      return {
        pel: [0.012, 0.92, 0],
        p: 0,
        head: 0,
        blade: 0,
        palm: (s) => [cos(tip), 0, -s * sin(tip)],
        axis: (s) => [sin(tip), 0, s * cos(tip)],
        hand: (s) => [mix(0.115, 0.08, t ** 3), mix(1.507, 2.085, t), s * (mix(0.288, 0.25, t) + 0.05 * Math.sin(Math.PI * t))],
        elbow: (s) => [mix(-0.34, -0.2, smooth(t / 0.4)), mix(-1, -0.1, t), s * mix(0, 0.9, smooth(t / 0.5))],
        foot: (s) => plant(s, [0, 0, s * 0.19], { out: 6 }),
        knee: (s) => [1, 0, s * 0.19],
        gear: (k) => bandUnderFeet(k, 0.07, 0.19, 2.6),
      }
    },
  },
  'pike-push-up': {
    kind: 'rep',
    yaw: 24,
    keys: 16,
    main: ['Deltoid, front', 'Deltoid, side'],
    help: ['triceps'],
    touch: { ...onHands, 'ball L': 'floor', 'ball R': 'floor' },
    pose: (t) => pike(t, { on: 0, legs: [22, 47], p: [134, 142], head: [142, 156], heel: [28, 36], hands: 0.79 }),
  },
  'elevated-pike-push-up': {
    kind: 'rep',
    yaw: 24,
    keys: 16,
    main: ['Deltoid, front', 'Deltoid, side'],
    help: ['triceps'],
    touch: { ...onHands, 'ball L': 'step', 'ball R': 'step' },
    pose: (t) => pike(t, { on: 0.45, legs: [56, 77], p: [160, 160], head: [164, 170], heel: [40, 50], hands: 0.85 }),
  },
  'handstand-push-up': {
    kind: 'rep',
    yaw: 14,
    pitch: 8,
    keys: 16,
    main: ['Deltoid, front', 'Deltoid, side'],
    help: ['triceps'],
    touch: { ...onHands, 'heel L': 'wall', 'heel R': 'wall', head: [['cushion', 1, 1]] },
    pose(t) {
      // Its back to the wall, so it faces away from it (-x), the fingers towards the wall. The head comes down ahead of
      // the hands, a little nearer to the wall; the heels slide down it.
      // The wall ends just past the near heel, so that it doesn't stand before the shoulders.
      const wallAt = 0.3
      const pel: V = [mix(0.05, 0.14, t), mix(1.103, 0.84, t), 0]
      const ankle = wallAt - 0.09
      return {
        pel,
        p: mix(183, 181, t),
        head: mix(180, 184, t),
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: (s) => [1, 0, s * 0.12],
        hand: (s) => [0, wristUp, s * 0.25],
        elbow: (s) => [-1, 0.2, s * 0.75],
        foot: (s) => ({ ankle: [ankle, pel[1] + Math.sqrt(0.857 ** 2 - (ankle - pel[0]) ** 2), s * 0.07], point: 20 }),
        knee: () => [-1, 0, 0],
        gear: () => [
          ...wall(wallAt, -1, { height: 2.15, width: 0.68, z: -0.21 }),
          box('cushion', [0.1, 0.02, 0], [0.11, 0.02, 0.13], 'pad', undefined, { r: 0.012 }),
        ],
      }
    },
  },
}
