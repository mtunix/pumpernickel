import { band, barbell, bench as flatBench, box, disc, dumbbell, line, ring, rod, table, tilted, weightStack } from '../gear.ts'
import { shoeOf } from '../skeleton.ts'
import { hang, plant } from '../stance.ts'
import { type Gear, type Move, type Pose, type Side, sides } from '../types.ts'
import { type V, X, Y, Z, add, at, cos, front, lean, len, mix, mul, norm, sin, smooth, sub, sum } from '../vec.ts'

// What a row works: the back between and under the shoulder blades, with the elbow's benders helping.
const back = ['lats', 'Rhomboids', 'Trapezius, middle part', 'Trapezius, lower part']
const benders = ['Biceps, long head', 'Biceps, short head', 'Brachialis']
const feetFlat = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' } as const

/** The shoulder blades: a little apart with the arms long, together at the end. */
const together = (t: number) => mix(5, -17, smooth(t))

/** Bent over at the hips with a flat back and soft knees: the trunk stays where it is all through the row. */
function bentOver(p: number, pel: V): Pick<Pose, 'pel' | 'p' | 'head' | 'foot' | 'knee'> {
  return {
    pel,
    p,
    head: p - 13,
    foot: (s) => plant(s, [0, 0, s * 0.12], { out: 8 }),
    knee: (s) => [1, 0.1, s * 0.1],
  }
}

/** A line that runs round a wheel: from this angle to that one about its middle, in the plane seen from the side. */
const round = (c: V, r: number, from: number, to: number, steps: number): V[] =>
  Array.from({ length: steps + 1 }, (_, i) => add(c, [r * cos(mix(from, to, i / steps)), r * sin(mix(from, to, i / steps)), 0]))

// ---------- the seated cable row's machine ----------

const low = { c: [1.115, 0.6, 0] as V, r: 0.05 }
const high = { c: [1.2375, 1.2, 0] as V, r: 0.0725 }
/** Where the cable from the handle at `g` meets the low wheel, which way it pulls, and how much of it is out. */
function pullFrom(g: V) {
  const v = sub(low.c, g)
  const l = len(v)
  const a = (Math.atan2(v[1], v[0]) - Math.asin(low.r / l)) * (180 / Math.PI)
  const d: V = [cos(a), sin(a), 0]
  return { d, up: [-d[1], d[0], 0] as V, wheel: a - 90, out: Math.sqrt(l * l - low.r * low.r) + (low.r * (90 - a) * Math.PI) / 180 }
}
const rowHandle = (t: number): V => [mix(0.697, 0.195, t), mix(0.8, 0.722, t) + 0.03 * sin(180 * t), 0]
/** Seat, foot plates and frame; one cable from the handle under the low wheel, over the high one, down to the plates. */
function rowStation(g: V): Gear[] {
  const pull = pullFrom(g)
  const lift = 0.015 + pull.out - pullFrom(rowHandle(0)).out
  const gear: Gear[] = []
  const apex = add(g, mul(pull.d, 0.125))
  const side = (v: V, z: number): V => add(v, [0, 0, z])
  for (const s of sides) {
    const grip = (y: number) => sum(g, mul(pull.up, y), [0, 0, s * 0.052])
    gear.push(rod('handle', grip(-0.062), grip(0.062), 0.0145, 'metal', { joins: ['cable'] }))
    for (const y of [-0.06, 0.06]) gear.push(rod('handle', grip(y), apex, 0.006, 'metal', { joins: ['cable'] }))
    gear.push(
      box('foot plate', [0.8965, 0.49, s * 0.155], [0.012, 0.15, 0.075], 'plate', tilted(10.1), { joins: ['frame'] }),
      rod('frame', [0.925, 0.27, s * 0.12], [0.925, 0.45, s * 0.12], 0.016),
      rod('frame', [1.22, 0.04, s * 0.17], [1.22, 1.29, s * 0.17], 0.02),
      rod('frame', side(low.c, s * 0.17), [1.22, 0.6, s * 0.17], 0.013),
      rod('frame', [1.31, 0.04, s * 0.085], [1.31, 1.29, s * 0.085], 0.007, 'metal', { joins: ['stack'] }),
    )
  }
  gear.push(
    box('seat', [-0.02, 0.315, 0], [0.2, 0.03, 0.15], 'pad', tilted(0), { r: 0.01, joins: ['frame'] }),
    box('frame', [0.47, 0.255, 0], [0.735, 0.028, 0.035]),
    box('frame', [1.22, 0.255, 0], [0.019, 0.028, 0.17]),
    box('frame', [-0.2, 0.12, 0], [0.025, 0.12, 0.03]),
    box('frame', [-0.2, 0.014, 0], [0.03, 0.014, 0.2]),
    box('frame', [0.925, 0.27, 0], [0.02, 0.02, 0.14]),
    box('frame', [1.27, 1.3, 0], [0.075, 0.022, 0.195]),
    box('frame', [1.275, 0.022, 0], [0.1, 0.022, 0.21]),
  )
  for (const { c, r } of [low, high])
    gear.push(
      rod('frame', side(c, -0.17), side(c, 0.17), 0.008, 'metal', { joins: ['pulley'] }),
      disc('pulley', c, Z, r, 0.0115, 'plate', { joins: ['cable'] }),
    )
  for (let i = 0; i < 10; i++) gear.push(box('stack', [1.31, 0.068 + i * 0.042 + (i > 5 ? lift : 0), 0], [0.06, 0.0185, 0.13], 'stack'))
  const top = 0.068 + 9 * 0.042 + 0.0185 + lift
  gear.push(rod('stack', [1.31, top, 0], [1.31, top + 0.035, 0], 0.011, 'metal', { joins: ['cable'] }))
  gear.push(
    line('cable', [apex, ...round(low.c, low.r, pull.wheel, 0, 7), ...round(high.c, high.r, 180, 0, 10), [1.31, top + 0.03, 0]], 0.0042, 'cable', {
      taut: true,
      joins: ['handle', 'pulley', 'stack'],
    }),
  )
  return gear
}

// ---------- the chest-supported row's bench ----------

const slope = 38 // degrees above level
const hinge: V = [0, 0.44, 0]
/** The bench seen from behind the seat: its back rises ahead, to lie on face down. */
function benchAhead(): Gear[] {
  const up: V = [cos(slope), sin(slope), 0]
  const out: V = [-sin(slope), cos(slope), 0]
  const on = (y: number, x: number) => sum(hinge, mul(up, y), mul(out, x))
  return [
    box('bench', on(0.38, -0.03), [0.36, 0.03, 0.135], 'pad', [up, out, Z], { r: 0.012 }),
    box('bench', [-0.16, 0.41, 0], [0.13, 0.03, 0.125], 'pad', tilted(0), { r: 0.012 }),
    box('bench', [0.17, 0.03, 0], [0.5, 0.025, 0.03]),
    rod('bench', [-0.14, 0.385, 0], [-0.14, 0.04, 0], 0.024),
    rod('bench', on(0.42, -0.065), [0.5, 0.05, 0], 0.02),
    box('bench', [-0.33, 0.02, 0], [0.03, 0.02, 0.17]),
    box('bench', [0.67, 0.02, 0], [0.03, 0.02, 0.2]),
  ]
}

// ---------- the T-bar ----------

const fixedEnd: V = [-1.35, 0.07, 0]
/** The bar turned up by so many degrees about its fixed end: `on(l, y)` is l along it and y over it. */
function tBar(angle: number) {
  const along: V = [cos(angle), sin(angle), 0]
  const over: V = [-sin(angle), cos(angle), 0]
  const on = (l: number, y = 0, z = 0): V => sum(fixedEnd, mul(along, l), mul(over, y), [0, 0, z])
  const gear: Gear[] = [
    rod('T-bar', on(0), on(1.79), 0.014, 'metal', { joins: ['holder'] }),
    rod('T-bar', on(1.78), on(2.12), 0.0245),
    disc('T-bar', on(1.783), along, 0.034, 0.008, 'metal'),
    // small plates: the chest has to pass over them, or the handles stop short of the belly
    ...[1.815, 1.85, 1.885, 1.92].map((l) => disc('T-bar', on(l), along, 0.105, 0.016, 'plate', { dished: true, kg: 7.5 })),
    disc('T-bar', on(1.948), along, 0.036, 0.012, 'metal'),
  ]
  for (const s of sides)
    gear.push(
      rod('T-bar', on(gripAt - 0.062, gripUnder, s * 0.075), on(gripAt + 0.062, gripUnder, s * 0.075), 0.0145),
      line('T-bar', [on(gripAt + 0.062, gripUnder, s * 0.075), on(gripAt + 0.085, gripUnder * 1.2, s * 0.045), on(gripAt + 0.095, -0.018)], 0.008, 'metal'),
    )
  gear.push(
    box('holder', [fixedEnd[0], 0.012, 0], [0.17, 0.012, 0.17]),
    ...sides.map((s) => box('holder', [fixedEnd[0], 0.05, s * 0.032], [0.03, 0.045, 0.006])),
    rod('holder', add(fixedEnd, [0, 0, -0.045]), add(fixedEnd, [0, 0, 0.045]), 0.008),
  )
  return { on, along, gear }
}
const gripAt = 1.655
const gripUnder = -0.03

// ---------- the row machine ----------

const pivot: V = [0.4, 1.5, 0]
const leverLong = 0.61
/** The lever's turn from hanging straight down, + ahead. */
const leverTurn = (t: number) => mix(20.5, -21, t)
/** Two levers turn about the axle on top; the wheel on it winds the cable up, which lifts the plates by as much. */
function rowMachine(t: number): Gear[] {
  const a = leverTurn(t)
  const down: V = [sin(a), -cos(a), 0]
  const on = (l: number, z: number): V => sum(pivot, mul(down, l), [0, 0, z])
  const wheel = 0.17
  const wound = ((leverTurn(0) - a) * Math.PI * wheel) / 180
  const cableY = pivot[1] - wheel
  const small = { c: [0.95, cableY - 0.07, 0] as V, r: 0.07 }
  const stack = weightStack([small.c[0] + small.r, 0, 0], 0.012 + wound, { height: 1.2, part: 'frame' })
  const gear: Gear[] = [...stack.gear]
  for (const s of sides) {
    gear.push(
      rod('lever', on(0, s * 0.235), on(leverLong - 0.07, s * 0.235), 0.017, 'metal'),
      rod('lever', on(leverLong - 0.075, s * 0.235), on(leverLong + 0.065, s * 0.235), 0.0145, 'metal'),
      box('frame', [0.5, 1.38, s * 0.05], [0.13, 0.14, 0.006], 'metal', tilted(0), { joins: ['lever'] }),
      rod('frame', [0.92, 0.03, s * 0.17], [0.92, 1.22, s * 0.17], 0.018),
    )
  }
  gear.push(
    rod('lever', add(pivot, [0, 0, -0.25]), add(pivot, [0, 0, 0.25]), 0.016, 'metal', { joins: ['frame'] }),
    disc('lever', pivot, Z, wheel - 0.004, 0.011, 'plate', { joins: ['cable'] }),
    box('frame', [0.6, 0.65, 0], [0.026, 0.63, 0.035]),
    box('frame', [0.6, 1.255, 0], [0.026, 0.025, 0.055]),
    box('pad', [0.128, 0.9, 0], [0.03, 0.13, 0.12], 'pad', tilted(0), { r: 0.012, joins: ['frame'] }),
    box('frame', [0.365, 0.9, 0], [0.215, 0.018, 0.02]),
    box('seat', [-0.02, 0.42, 0], [0.18, 0.03, 0.17], 'pad', tilted(0), { r: 0.012, joins: ['frame'] }),
    box('frame', [-0.02, 0.22, 0], [0.028, 0.18, 0.028]),
    box('frame', [0.44, 0.02, 0], [0.62, 0.02, 0.03]),
    box('frame', [-0.14, 0.02, 0], [0.03, 0.02, 0.2]),
    box('frame', [0.95, 0.02, 0], [0.13, 0.02, 0.21]),
    box('frame', [0.95, 1.2, 0], [0.1, 0.018, 0.19], 'metal', tilted(0), { joins: ['pulley', 'cable'] }),
    rod('frame', add(small.c, [0, 0, -0.17]), add(small.c, [0, 0, 0.17]), 0.008, 'metal', { joins: ['pulley'] }),
    disc('pulley', small.c, Z, small.r - 0.003, 0.01, 'plate', { joins: ['cable'] }),
    line(
      'cable',
      [...round(pivot, wheel, 215 + leverTurn(0) + (a - leverTurn(0)), 270, 10), ...round(small.c, small.r, 90, 0, 8), stack.top],
      0.0042,
      'cable',
      { taut: true, joins: ['pulley', 'stack', 'lever', 'frame'] },
    ),
  )
  return gear
}

// ---------- hanging under a bar, a table or rings, the heels on the floor ----------

const heelRoll = 0.017
/** Lying low the feet point away a little, so the body gets as far under the bar as the heels let it. */
const pointing = (t: number) => mix(28, -5, t)
/**
 * One line from heels to head, `rise` degrees above level, turning about the heels at x = 0; the feet pointed away by so
 * many degrees.
 */
function oneLine(rise: number, pointed = 0) {
  const p = rise - 90
  const [up, out] = [lean(p), front(p)]
  const toes = add(mul(out, cos(pointed)), mul(up, -sin(pointed)))
  const sole = add(mul(up, -cos(pointed)), mul(out, -sin(pointed)))
  const ankle = sum([0, heelRoll, 0], mul(toes, 0.052), mul(sole, -0.061))
  const pel = add(ankle, mul(up, 0.857))
  const body: Pick<Pose, 'pel' | 'p' | 'head' | 'foot' | 'knee'> = {
    pel,
    p,
    head: p + 2,
    foot: (s: Side) => ({ ankle: add(ankle, [0, 0, s * 0.095]), ...shoeOf(toes, sole) }),
    knee: () => out,
  }
  /** A point of the trunk as it is in this line: x ahead of the spine, y above the hips. */
  const on = (x: number, y: number, z = 0): V => sum(pel, mul(up, y), mul(out, x), [0, 0, z])
  return { body, on, up, out }
}

export const rows: Record<string, Move> = {
  'barbell-row': {
    kind: 'lift',
    yaw: -36,
    pitch: 16,
    main: back,
    help: benders,
    touch: { ...feetFlat, 'hand L': 'barbell', 'hand R': 'barbell', belly: [['barbell', 1, 1]] },
    pose(t) {
      return {
        ...bentOver(57, [-0.21, 0.874, 0]),
        blade: together(t),
        palm: () => [-1, 0, 0],
        axis: () => Z,
        // from hanging under the shoulders up and back to the stomach
        hand: (s, k) => add(at([0.2, 0.505, 0], k.B(0.117, 0.19, 0), t), [0, 0, s * 0.27]),
        elbow: (s) => [-0.7, 0.6, s * 0.35],
        gear: (k) => barbell(at(k.hands[0], k.hands[1], 0.5)),
      }
    },
  },

  'one-arm-dumbbell-row': {
    kind: 'lift',
    yaw: -32,
    pitch: 24,
    main: back,
    help: benders,
    one: 1,
    touch: { ...feetFlat, 'hand L': 'bench', 'hand R': 'dumbbell' },
    pose(t) {
      return {
        pel: [-0.35, 0.885, -0.025], // a little over the bench, whose hand holds up the side that rows
        p: 71,
        head: 62,
        blade: (s) => (s > 0 ? together(t) : 0),
        grip: (s) => (s > 0 ? 'bar' : 'flat'),
        palm: (s) => (s > 0 ? [0, 0, -1] : [0, -1, 0]),
        point: (s) => (s > 0 ? undefined : [1, 0, -0.1]),
        axis: (s) => (s > 0 ? [1, 0, 0] : undefined),
        // the dumbbell hangs under the shoulder and goes up and back to the hip
        hand: (s, k) =>
          s > 0 ? add(at(hang(k, 1, 0.13, 0.225, 0.6225), k.B(0.005, 0.13, 0.24), t), [0.05 * sin(180 * t), 0, 0.012 * sin(180 * t)]) : [0.14, 0.485, -0.2],
        elbow: (s) => (s > 0 ? [-0.6, 1, 0.12] : [-1, 0, -0.25]),
        foot: (s) => plant(s, s > 0 ? [-0.5, 0, 0.14] : [-0.27, 0, -0.14], { out: 8 }),
        knee: (s) => [1, 0.1, s * 0.12],
        gear: (k) => [...flatBench([0.54, 0, -0.17], { length: 1.05, top: 0.463 }), ...dumbbell(k.hands[1], k.hold[1].axis)],
      }
    },
  },

  'seated-cable-row': {
    kind: 'lift',
    yaw: -34,
    pitch: 14,
    main: back,
    help: benders,
    held: 'the cable and the foot plates',
    touch: {
      hips: 'seat',
      'ball L': 'foot plate',
      'ball R': 'foot plate',
      'heel L': 'foot plate',
      'heel R': 'foot plate',
      'hand L': 'handle',
      'hand R': 'handle',
    },
    pose(t) {
      const p = mix(8, -4, t)
      const g = rowHandle(t)
      const { up } = pullFrom(g)
      return {
        pel: [0, 0.462, 0],
        p,
        head: p * 0.3,
        blade: together(t),
        drop: 0.006 * t,
        palm: (s) => [0, 0, -s],
        axis: () => up,
        hand: (s) => add(g, [0, 0, s * 0.052]),
        elbow: (s) => [-1, mix(-1.2, -0.3, t), s * 0.5],
        foot: (s) => ({ ankle: [0.808, 0.45, s * 0.155], ball: [0.075, 0.122, 0], toe: [0.0854, 0.18, 0], heel: [0.043, -0.057, 0] }),
        knee: (s) => [-0.1, 1, s * 0.22],
        gear: () => rowStation(g),
      }
    },
  },

  'dumbbell-bent-over-row': {
    kind: 'lift',
    yaw: -36,
    pitch: 18,
    main: back,
    help: benders,
    touch: { ...feetFlat, 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      return {
        ...bentOver(64, [-0.215, 0.868, 0]),
        blade: together(t),
        palm: (s) => [mix(-0.5, 0, t), 0, -s],
        axis: (s) => norm([1, 0, s * mix(-0.5, 0, t)]),
        hand: (s, k) => at(hang(k, s, 0.23, s * 0.235, 0.6225), k.B(-0.005, 0.13, s * 0.225), t),
        elbow: (s) => [-0.6, 1, s * 0.25],
        gear: (k) => sides.flatMap((s, i) => dumbbell(k.hands[i], k.hold[s].axis)),
      }
    },
  },

  'chest-supported-row': {
    kind: 'lift',
    yaw: -38,
    pitch: 20,
    main: back,
    help: benders,
    touch: { chest: 'bench', belly: 'bench', 'ball L': 'floor', 'ball R': 'floor', 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      const p = 90 - slope
      return {
        pel: sum(hinge, mul(lean(p), 0.27), mul(front(p), -0.113)),
        p,
        head: 44,
        blade: together(t),
        palm: (s) => [0, 0, -s],
        axis: () => X,
        hand: (s, k) => at(hang(k, s, 0.57, s * 0.215, 0.6225), k.B(-0.01, 0.14, s * 0.225), t),
        elbow: (s) => [-0.6, 1, s * 0.25],
        foot: (s) => plant(s, [-0.46, 0.004, s * 0.31], { heel: 32, out: 6 }),
        knee: (s) => [1, 0, s * 0.35],
        gear: (k) => [...benchAhead(), ...sides.flatMap((s, i) => dumbbell(k.hands[i], k.hold[s].axis))],
      }
    },
  },

  't-bar-row': {
    kind: 'lift',
    yaw: -40,
    pitch: 16,
    main: back,
    help: benders,
    touch: { ...feetFlat, 'hand L': 'T-bar', 'hand R': 'T-bar' },
    pose(t) {
      const bar = tBar(mix(19.3, 30.2, t))
      return {
        ...bentOver(45, [-0.22, 0.874, 0]),
        blade: together(t),
        palm: (s) => [0, 0, -s],
        axis: () => bar.along,
        hand: (s) => bar.on(gripAt, gripUnder, s * 0.075),
        elbow: (s) => [-0.8, 0.5, s * 0.5],
        foot: (s) => plant(s, [0, 0, s * 0.17], { out: 12 }),
        knee: (s) => [1, 0.1, s * 0.2],
        gear: () => bar.gear,
      }
    },
  },

  'machine-row': {
    kind: 'lift',
    yaw: -38,
    pitch: 14,
    main: back,
    help: benders,
    touch: { ...feetFlat, hips: 'seat', chest: 'pad', 'hand L': 'lever', 'hand R': 'lever' },
    pose(t) {
      const a = leverTurn(t)
      const down: V = [sin(a), -cos(a), 0]
      return {
        pel: [-0.02, 0.572, 0],
        p: 0,
        head: 0,
        blade: together(t),
        drop: 0.006 * t,
        palm: (s) => [0, 0, -s],
        axis: () => down,
        hand: (s) => sum(pivot, mul(down, leverLong), [0, 0, s * 0.235]),
        elbow: (s) => [-1, -0.6, s * 0.35],
        foot: (s) => plant(s, [0.4, 0, s * 0.17], { out: 6 }),
        knee: (s) => [1, 1, s * 0.15],
        gear: () => rowMachine(t),
      }
    },
  },

  'band-row': {
    kind: 'lift',
    rest: 0.9,
    yaw: -38,
    pitch: 18,
    main: back,
    help: benders,
    held: 'the band',
    touch: { hips: 'floor', 'heel L': 'floor', 'heel R': 'floor', 'ball L': 'band', 'ball R': 'band', 'hand L': 'band', 'hand R': 'band' },
    pose(t) {
      const ankle = (s: Side): V => [0.835, 0.08, s * 0.1]
      return {
        pel: [0, mix(0.122, 0.125, t), 0],
        rad: 0.005,
        p: mix(6, -2, t),
        head: 0,
        blade: together(t),
        drop: 0.006 * t,
        palm: (s) => [0, 0, -s],
        axis: () => Y,
        hand: (s) => [mix(0.645, 0.15, t), mix(0.355, 0.3, t), s * mix(0.13, 0.17, t)],
        elbow: (s) => [-1, -0.5, s * 0.35],
        foot: (s) => ({ ankle: ankle(s), ...shoeOf(norm([0.12, 1, 0]), norm([1, -0.12, 0])) }),
        knee: (s) => [0, 1, s * 0.05],
        gear: (k) => {
          // from fist to fist, round the outer edge of each foot and across the middle of both soles
          const end = (s: Side): V[] => {
            const h = k.hands[s < 0 ? 0 : 1]
            const a = ankle(s)
            return [add(h, [0, 0.055, 0]), h, add(h, [0.004, -0.042, 0]), add(a, [0.046, 0.055, s * 0.052]), add(a, [0.0825, 0.055, s * 0.043])]
          }
          return [band([...end(-1), ...end(1).reverse()], 0.62, { across: Y })]
        },
      }
    },
  },

  'inverted-row': {
    kind: 'lift',
    yaw: -28,
    pitch: 5,
    main: back,
    help: benders,
    held: 'the bar in the rack',
    touch: { 'heel L': 'floor', 'heel R': 'floor', 'hand L': 'barbell', 'hand R': 'barbell', chest: [['barbell', 1, 1]] },
    pose(t) {
      const bar = oneLine(28.3, pointing(1)).on(0.139, 0.42)
      return {
        ...oneLine(mix(5.6, 28.3, t), pointing(t)).body,
        blade: together(t),
        palm: () => X,
        axis: () => Z,
        hand: (s) => add(bar, [0, 0, s * 0.29]),
        elbow: (s) => [0.2, -1, s * 0.4],
        gear: () => [...barbell(bar, { plate: 0 }), ...rack(bar)],
      }
    },
  },

  'table-row': {
    kind: 'lift',
    yaw: -28,
    pitch: 5,
    main: back,
    help: benders,
    held: 'the table',
    touch: { 'heel L': 'floor', 'heel R': 'floor', 'hand L': 'table', 'hand R': 'table', chest: [['table', 1, 1]] },
    pose(t) {
      const edge = oneLine(26.6, pointing(1)).on(0.124, 0.42)
      const top = edge[1] + 0.03
      return {
        ...oneLine(mix(4.45, 26.6, t), pointing(t)).body,
        blade: together(t),
        grip: 'tips',
        fingers: [78, 12, 6],
        thumb: 0,
        palm: () => X,
        point: () => Y,
        hand: (s) => [edge[0] + 0.058, top, s * 0.25],
        elbow: (s) => [0.2, -1, s * 0.4],
        gear: () => table([edge[0] + 0.4, 0, 0], top, [0.4, 0.62]),
      }
    },
  },

  'ring-row': {
    kind: 'lift',
    keys: 18,
    yaw: -34,
    pitch: 8,
    main: back,
    help: benders,
    held: 'the rings',
    touch: { 'heel L': 'floor', 'heel R': 'floor', 'hand L': 'rings', 'hand R': 'rings' },
    pose(t) {
      // the rings swing on straps of one length: at first in one line with the straight arms, at last by the chest's sides
      const swing = mix(33, 8, 1 - (1 - t) ** 1.5)
      const up = (s: Side): V => [-0.2, 2.3, s * 0.215]
      const turned = 90 * smooth(t)
      return {
        ...oneLine(mix(29.45, 65, t)).body,
        blade: together(t),
        // palms down at first, facing each other at the end
        palm: (s) => [cos(turned), 0, -s * sin(turned)],
        axis: (s) => [sin(turned), 0, s * cos(turned)],
        hand: (s) => add(up(s), mul(lean(swing), -1.18)),
        elbow: (s) => [0.2, -1, s * 0.3],
        gear: (k) => sides.flatMap((s, i) => ring(k.hands[i], k.hold[s].axis, up(s))),
      }
    },
  },
}

/** Two uprights with hooks that hold the bar. */
function rack(bar: V): Gear[] {
  return sides.flatMap((s) => [
    rod('rack', [bar[0] + 0.05, 0.03, s * 0.5], [bar[0] + 0.05, 1.08, s * 0.5], 0.024),
    box('rack', [bar[0] + 0.05, 0.015, s * 0.5], [0.3, 0.015, 0.03]),
    box('rack', add(bar, [0.005, -0.019, s * 0.5]), [0.035, 0.005, 0.02]),
    box('rack', add(bar, [-0.026, -0.005, s * 0.5]), [0.004, 0.016, 0.02]),
  ])
}
