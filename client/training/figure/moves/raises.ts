import { anchor, arc, band, barbell, box, cableStation, disc, dumbbell, handle, line, rod, rope, weightStack } from '../gear.ts'
import { plant } from '../stance.ts'
import type { Gear, Move, Side, Skeleton } from '../types.ts'
import { type V, X, Y, Z, add, at, cos, cross, len, mix, mul, norm, sin, smooth, sub } from '../vec.ts'

const feetFlat: Move['touch'] = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' }
/** Feet as wide as the hips, the knees just soft. */
const stand = (z = 0.12, out = 9) => ({
  foot: (s: Side) => plant(s, [0, 0, s * z], { out }),
  knee: (s: Side): V => [1, 0, s * z],
})

const dumbbells = (k: Skeleton, kg = 8): Gear[] => ([-1, 1] as const).flatMap((s, i) => dumbbell(k.hands[i], k.hold[s].axis, { kg }))

/**
 * A nearly straight arm lifted `up` degrees from hanging, in an upright plane `ahead` degrees ahead of straight to the
 * side, its elbow bent a little towards the front.
 */
function lifted(s: Side, up: number, ahead: number, bent = 12): { arm: [V, V]; out: V; down: V } {
  const plane: V = [sin(ahead), 0, s * cos(ahead)]
  const front: V = [cos(ahead), 0, -s * sin(ahead)]
  const out = add(mul(plane, sin(up)), [0, -cos(up), 0])
  return {
    arm: [norm(sub(out, mul(front, sin(bent / 2)))), norm(add(out, mul(front, sin(bent / 2))))],
    out,
    // what faces the body while the arm hangs, and the floor once it is level
    down: add(mul(plane, -cos(up)), [0, -sin(up), 0]),
  }
}

/** The end of a band folded into a fist, and where the band leaves it, on the little finger's side. */
function fold(c: V, thumb: V): { gear: Gear; leaves: V } {
  const out = mul(norm(thumb), -1)
  return { gear: rod('fold', add(c, mul(out, -0.056)), add(c, mul(out, 0.05)), 0.0115, 'band', { joins: ['band'] }), leaves: add(c, mul(out, 0.05)) }
}
/** Which way the thumb's side of a fist points. */
const thumbOf = (k: Skeleton, s: Side): V => {
  const { axis } = k.hold[s]
  const thumb = k.F[`W${s}`].Z
  return axis[0] * thumb[0] + axis[1] * thumb[1] + axis[2] * thumb[2] < 0 ? mul(axis, -1) : axis
}

/**
 * A reverse fly machine: a seat, a chest pad on a post, and two levers that hang from above and turn about the
 * shoulders. On each lever's shaft sits a wheel that winds up a cable to the weights. `open`: how far the levers are
 * turned out from straight ahead.
 */
const flyShaft = { x: 0.01, z: 0.12, reach: 0.655, start: 9 }
const flyHandle = (s: Side, open: number, y: number): V => [flyShaft.x + flyShaft.reach * cos(open), y, s * (flyShaft.z + flyShaft.reach * sin(open))]
function reverseFlyMachine(open: number, { seat, handles, pad }: { seat: number; handles: number; pad: V }): Gear[] {
  const wheel = 0.07
  const roller = 0.045
  const high = 1.56
  const wound = open - flyShaft.start
  const stack = weightStack([0.7, 0, 0], 0.004 + (wheel * wound * Math.PI) / 180, { height: 1.58, part: 'frame' })
  const parts = [...stack.gear, box('stack', add(stack.top, [0, 0, 0]), [0.012, 0.008, 0.05], 'metal', undefined, { joins: ['cable', 'frame'] })]
  for (const s of [-1, 1] as const) {
    const shaft: V = [flyShaft.x, high, s * flyShaft.z]
    const end = flyHandle(s, open, handles)
    // the cable leaves the wheel on its outer side, runs over a roller above the weights and down to them
    const down: V = [0.7, high, s * 0.03]
    const way = norm(sub(down, shaft))
    const over = add(down, mul(way, -roller))
    const d = sub(over, shaft)
    const share = wheel / len(d)
    const outer = mul(cross(way, Y), s * Math.sign(cross(way, Y)[2]))
    const leaves = add(shaft, add(mul(way, wheel * share), mul(outer, wheel * Math.sqrt(1 - share * share))))
    const middle = add(over, [0, -roller, 0])
    const flat = norm(sub(over, leaves))
    parts.push(
      rod('lever', [shaft[0], high + 0.06, shaft[2]], [shaft[0], high - 0.06, shaft[2]], 0.014, 'metal', { joins: ['frame', 'cable'] }),
      disc('lever', shaft, Y, wheel - 0.003, 0.009, 'plate', { joins: ['cable'] }),
      rod('lever', [shaft[0], high - 0.05, shaft[2]], [end[0], high - 0.05, end[2]], 0.018),
      rod('lever', [end[0], high - 0.05, end[2]], [end[0], handles - 0.075, end[2]], 0.0145),
      disc('pulley', middle, cross(flat, Y), roller - 0.003, 0.008, 'plate', { joins: ['cable', 'frame'] }),
      line(
        'cable',
        [
          add(middle, add(mul(flat, roller), [0, stack.top[1] - middle[1], 0])),
          ...arc(add(middle, mul(flat, roller)), middle, cross(flat, Y), 90, 8),
          ...arc(leaves, shaft, Y, -s * (25 + wound), 10),
        ],
        0.004,
        'cable',
        { taut: true, joins: ['pulley', 'lever', 'stack', 'frame'] },
      ),
      box('frame', [0.37, high + 0.055, s * flyShaft.z], [0.41, 0.02, 0.022]),
      rod('frame', [0.77, 0.03, s * 0.19], [0.77, high + 0.05, s * 0.19], 0.022),
    )
  }
  parts.push(
    box('frame', [0.7, 0.015, 0], [0.11, 0.015, 0.23]),
    box('frame', [0.655, high + 0.055, 0], [0.022, 0.02, 0.15]),
    box('frame', [0.77, high + 0.055, 0], [0.026, 0.02, 0.215]),
    rod('frame', [0.655, high + 0.05, 0], [0.655, high - 0.05, 0], 0.008, 'metal', { joins: ['pulley', 'cable'] }),
    rod('frame', [0.655, high - roller, -0.06], [0.655, high - roller, 0.06], 0.007, 'metal', { joins: ['pulley', 'cable'] }),
    box('frame', [0.3, 0.02, 0], [0.42, 0.02, 0.03]),
    box('frame', [0.42, 0.55, 0], [0.026, 0.54, 0.026]),
    rod('frame', [0.42, pad[1], 0], [pad[0] + 0.02, pad[1], 0], 0.018, 'metal', { joins: ['pad'] }),
    box('pad', pad, [0.028, 0.14, 0.11], 'pad', undefined, { r: 0.012 }),
    box('seat', [-0.02, seat - 0.03, 0], [0.17, 0.03, 0.15], 'pad', undefined, { r: 0.012 }),
    rod('seat', [-0.02, seat - 0.05, 0], [-0.02, 0.03, 0], 0.026, 'metal', { joins: ['frame'] }),
  )
  return parts
}

/** Both hands from straight ahead to beside the ears, the elbows high: the pull to the face, for the rope and the band. */
function facePull(t: number) {
  const hands = (s: Side, u = t): V => [mix(0.6, 0.05, u), mix(1.5, 1.6, u), s * mix(0.075, 0.235, smooth(u))]
  // The pull comes in on the little finger's side; the thumbs point up at first and back past the ears at the end.
  const thumb = (s: Side, u = t): V => norm(at([-0.55, 0.8, s * 0.1], [-0.8, 0.45, s * 0.35], u))
  return {
    hands,
    thumb,
    pose: {
      pel: [-0.02, 0.925, 0] as V,
      p: -1,
      head: 0,
      blade: mix(4, -15, smooth(t)),
      drop: 0.004,
      palm: (s: Side): V => at([0, 0, -s], [0.25, 0, -s], t),
      axis: (s: Side) => thumb(s),
      hand: (s: Side) => hands(s),
      elbow: (s: Side): V => [mix(0, -0.75, t), mix(-0.25, -0.1, t), s],
      ...stand(0.14, 10),
    },
  }
}

export const raises: Record<string, Move> = {
  'lateral-raise': {
    kind: 'lift',
    yaw: 62,
    main: ['Deltoid, side'],
    help: [],
    touch: feetFlat,
    pose(t) {
      const up = mix(10, 88, t)
      return {
        pel: [-0.01, 0.927, 0],
        p: 2,
        head: 1,
        arm: (s) => lifted(s, up, mix(4, 12, t), 16).arm,
        palm: (s) => lifted(s, up, mix(4, 12, t)).down,
        ...stand(),
        gear: (k) => dumbbells(k),
      }
    },
  },
  'dumbbell-front-raise': {
    kind: 'lift',
    yaw: 38,
    main: ['Deltoid, front'],
    help: [],
    touch: feetFlat,
    pose(t) {
      const up = mix(18, 89, t)
      return {
        pel: [-0.02, 0.927, 0],
        p: 0,
        head: 0,
        arm: (s) => [
          [sin(up - 4), -cos(up - 4), s * 0.05],
          [sin(up + 4), -cos(up + 4), s * 0.03],
        ],
        palm: () => [-cos(up), -sin(up), 0],
        axis: () => Z,
        ...stand(),
        gear: (k) => dumbbells(k, 6),
      }
    },
  },
  'cable-lateral-raise': {
    kind: 'lift',
    yaw: 66,
    one: 1,
    main: ['Deltoid, side'],
    help: [],
    touch: { ...feetFlat, 'hand L': 'hips' },
    held: 'the cable',
    pose(t) {
      const from: V = [0.17, 0.16, -0.8]
      const handAt = (u: number): V => {
        const up = mix(2, 88, u)
        const ahead = mix(17, 9, u)
        return add([-0.015, 1.413, 0.174], mul([sin(ahead), -cos(up) * cos(ahead), sin(up) * cos(ahead)], 0.612))
      }
      const grip = (u: number) => handle(handAt(u), X, from)
      const up = mix(2, 88, t)
      return {
        pel: [-0.02, 0.927, 0],
        p: 1,
        head: 0,
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        palm: (s, k) => (s > 0 ? [0, -sin(up), -cos(up)] : k.R([-0.1, -0.2, 1])),
        point: (s) => (s > 0 ? undefined : norm([0.45, -1, 0.15])),
        axis: () => X,
        hand: (s, k) => (s > 0 ? handAt(t) : k.B(0.02, 0.1, -0.165)),
        elbow: (s) => (s > 0 ? [-1, 0.1, 0.35] : [-0.35, -0.1, -1]),
        ...stand(0.13),
        gear: () => [...grip(t).gear, ...cableStation(from, grip(t).eye, grip(0).eye, { facing: Z, height: 1.9 })],
      }
    },
  },
  'band-lateral-raise': {
    kind: 'lift',
    yaw: 62,
    main: ['Deltoid, side'],
    help: [],
    touch: feetFlat,
    pose(t) {
      const up = mix(12, 88, t)
      return {
        pel: [-0.01, 0.924, 0],
        p: 2,
        head: 1,
        arm: (s) => lifted(s, up, mix(4, 12, t), 16).arm,
        palm: (s) => lifted(s, up, mix(4, 12, t)).down,
        ...stand(0.15, 6),
        gear: (k) => {
          const ends = ([-1, 1] as const).map((s, i) => fold(k.hands[i], thumbOf(k, s)))
          const under = (s: Side): V[] => [
            [0.03, 0.012, s * 0.2],
            [0.03, 0.003, s * 0.188],
          ]
          return [
            ...ends.map((end) => end.gear),
            band([ends[0].leaves, ...under(-1), ...under(1).reverse(), ends[1].leaves], 1.7, { across: X, joins: ['fold'] }),
          ]
        },
      }
    },
  },
  'scaption-raise': {
    kind: 'lift',
    yaw: 58,
    main: ['Deltoid, side', 'Deltoid, front'],
    help: ['Supraspinatus', 'Infraspinatus'],
    touch: feetFlat,
    pose(t) {
      const up = mix(13, 88, t)
      const ahead = 42
      // The thumbs lead all the way up; past the thighs the palms still face in.
      const turned = mix(4, ahead, smooth(t / 0.7))
      return {
        pel: [-0.015, 0.927, 0],
        p: 1,
        head: 0,
        drop: 0.004,
        arm: (s) => lifted(s, up, ahead, 10).arm,
        palm: (s) => [sin(turned), 0, -s * cos(turned)],
        ...stand(),
        gear: (k) => dumbbells(k, 5),
      }
    },
  },
  'barbell-upright-row': {
    kind: 'lift',
    yaw: 42,
    main: ['Deltoid, side', 'Deltoid, front'],
    help: ['Trapezius, upper part', 'biceps'],
    touch: feetFlat,
    pose(t) {
      return {
        pel: [-0.025, 0.926, 0],
        p: 1,
        head: 0,
        blade: mix(3, 0, t),
        palm: () => [-1, 0, 0],
        // the wrists give a little, so the fists stay squarer to the bar than the forearms
        point: (s) => [mix(0.28, 0.2, t), -1, -s * 0.75 * sin(90 * t)],
        axis: () => Z,
        hand: (s) => [mix(0.115, 0.13, t), mix(0.812, 1.21, t), s * 0.215],
        elbow: (s) => [mix(-0.5, 0, t), mix(0, 0.42, t), s],
        ...stand(),
        gear: (k) => barbell([k.hands[1][0], k.hands[1][1], 0], { plate: 0.16, kg: 30 }),
      }
    },
  },
  'dumbbell-shrug': {
    kind: 'lift',
    frame: { at: [0, 1.23, 0], size: 1.32 },
    rest: 1,
    yaw: -58,
    main: ['Trapezius, upper part', 'Trapezius, middle part'],
    help: ['Levator scapulae'],
    touch: feetFlat,
    pose(t) {
      return {
        pel: [-0.01, 0.927, 0],
        p: 2,
        head: 1,
        drop: mix(0.012, -0.048, t),
        // the arms only hang: the shoulders carry them straight up
        arm: (s) => [
          [0.03, -1, s * 0.19],
          [0.09, -1, s * 0.12],
        ],
        palm: (s) => [0, 0, -s],
        axis: () => X,
        ...stand(),
        gear: (k) => dumbbells(k, 24),
      }
    },
  },
  'rear-delt-fly': {
    kind: 'lift',
    yaw: -48,
    pitch: 24,
    main: ['Deltoid, rear'],
    help: ['Trapezius, middle part', 'Rhomboids', 'Teres major'],
    touch: feetFlat,
    pose(t) {
      const up = mix(6, 84, t)
      return {
        pel: [-0.2, 0.868, 0],
        p: 75,
        head: 62,
        blade: mix(3, -12, smooth(t)),
        arm: (s) => lifted(s, up, 0, 18).arm,
        palm: (s) => lifted(s, up, 0).down,
        ...stand(0.13),
        gear: (k) => dumbbells(k, 5),
      }
    },
  },
  'machine-reverse-fly': {
    kind: 'lift',
    rest: 1,
    yaw: -146,
    pitch: 16,
    main: ['Deltoid, rear'],
    help: ['Trapezius, middle part', 'Rhomboids', 'Teres major'],
    touch: { ...feetFlat, hips: 'seat', chest: 'pad' },
    pose(t) {
      const open = mix(flyShaft.start, 96, t)
      const p = 3
      const y = 1.06
      return {
        pel: [0, 0.582, 0],
        p,
        head: 1,
        blade: mix(4, -14, t),
        drop: 0.004,
        palm: (s) => [sin(open), 0, -s * cos(open)],
        axis: () => Y,
        hand: (s) => flyHandle(s, open, y),
        elbow: (s) => [-sin(open), -0.35, s * cos(open)],
        foot: (s) => plant(s, [0.36, 0, s * 0.22], { out: 14 }),
        knee: (s) => [1, 1, s * 0.35],
        gear: (k) => reverseFlyMachine(open, { seat: 0.47, handles: y, pad: add(k.B(0, 0.3, 0), [0.147, 0, 0]) }),
      }
    },
  },
  'band-pull-apart': {
    kind: 'lift',
    yaw: 14,
    pitch: 25,
    main: ['Deltoid, rear'],
    help: ['Trapezius, middle part', 'Rhomboids'],
    touch: { ...feetFlat, chest: [['band', 1, 1]] },
    pose(t) {
      const open = mix(4, 79.6, t)
      // along the band, which stays straight between the hands
      return {
        pel: [-0.01, 0.928, 0],
        p: 2,
        head: 1,
        blade: mix(0, -17, smooth(t)),
        palm: () => [0, -1, 0],
        axis: (s) => [-sin(open) * s, 0, cos(open)],
        hand: (s, k) => add(k.sh(s), [0.624 * cos(open), -0.02, s * 0.624 * sin(open)]),
        elbow: (s) => [-0.2, -1, s * 0.35],
        ...stand(0.12, 8),
        gear: (k) => {
          const ends = ([-1, 1] as const).map((s, i) => fold(k.hands[i], mul(thumbOf(k, s), -1)))
          return [...ends.map((end) => end.gear), band([ends[0].leaves, ends[1].leaves], 0.2, { joins: ['fold'] })]
        },
      }
    },
  },
  'prone-y-raise': {
    kind: 'lift',
    rest: 1,
    yaw: 0,
    pitch: 9,
    main: ['Deltoid, rear'],
    help: ['Trapezius, lower part', 'Trapezius, middle part', 'Supraspinatus', 'Infraspinatus'],
    touch: { hips: 'floor', belly: 'floor', 'toes L': 'floor', 'toes R': 'floor', 'hand L': [['floor', 0, 0]], 'hand R': [['floor', 0, 0]] },
    pose(t) {
      const up = mix(-8, 16, t)
      return {
        pel: [0, 0.108, 0],
        p: 87.5,
        head: 88,
        blade: mix(0, -8, smooth(t)),
        drop: mix(-0.005, 0.012, smooth(t)),
        grip: 'flat',
        arm: (s) => [
          [cos(up) * cos(32), sin(up), s * cos(up) * sin(32)],
          [cos(up) * cos(32), sin(up), s * cos(up) * sin(32)],
        ],
        palm: (s) => [sin(32), 0, -s * cos(32)],
        elbow: (s) => [-0.5, 0, s * 0.85],
        leg: () => [
          [-1, -0.055, 0],
          [-1, -0.062, 0],
        ],
        flex: 58,
        gear: () => [],
      }
    },
  },
  'band-face-pull': {
    kind: 'lift',
    yaw: -140,
    pitch: 14,
    main: ['Deltoid, rear'],
    help: ['Infraspinatus', 'Teres minor'],
    touch: feetFlat,
    held: 'the band',
    pose(t) {
      const { pose, thumb } = facePull(t)
      const ring: V = [1.2, 1.6, 0]
      return {
        ...pose,
        gear: (k) => {
          const ends = ([-1, 1] as const).map((s, i) => fold(k.hands[i], thumb(s)))
          return [...ends.map((end) => end.gear), ...anchor(ring), band([ends[0].leaves, ring, ends[1].leaves], 1, { joins: ['fold'] })]
        },
      }
    },
  },
  'face-pull': {
    kind: 'lift',
    yaw: -140,
    pitch: 14,
    main: ['Deltoid, rear'],
    help: ['Infraspinatus', 'Teres minor'],
    touch: feetFlat,
    held: 'the cable',
    pose(t) {
      const from: V = [1.4, 1.62, 0]
      const { pose, hands, thumb } = facePull(t)
      // the rope's two halves keep their length, from the ring to where they enter the fists, while the hands go apart
      const eyeAt = (u: number): V => {
        const [x, y, z] = sub(hands(1, u), mul(thumb(1, u), 0.05))
        return add([x, y, 0], mul(norm(sub(from, [x, y, 0])), Math.sqrt(0.28 ** 2 - z ** 2)))
      }
      const eye = eyeAt(t)
      return {
        ...pose,
        gear: (k) => [
          ...rope(
            eye,
            ([-1, 1] as const).map((s, i) => ({ c: k.hands[i], axis: thumb(s) })),
          ),
          ...cableStation(from, eye, eyeAt(0), { height: 2.02 }),
        ],
      }
    },
  },
}
