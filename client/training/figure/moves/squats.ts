import { arc, band, barbell, box, disc, dumbbell, line, rod, step, wall, weightStack } from '../gear.ts'
import { onBall, plant } from '../stance.ts'
import type { Axes, Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { type V, Y, Z, add, clamp, cos, dot, front, lean, mix, mul, norm, sin, sub, sum, table } from '../vec.ts'

/** Both feet flat, about shoulder width and turned out, the knees over the toes. */
const wide = (out = 16, z = 0.16): Pick<Pose, 'foot' | 'knee'> => ({
  foot: (s) => plant(s, [0, 0, s * z], { out }),
  knee: (s) => [1, 0.2, s * 0.34],
})
const feetFlat: Move['touch'] = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' }

/** On the right leg, the left one stretched out ahead and `raised` degrees up from hanging, the arms ahead for balance. */
function oneLegged(hips: V, raised: number): Pick<Pose, 'pel' | 'grip' | 'palm' | 'arm' | 'elbow' | 'foot' | 'knee'> {
  const arms = mix(45, 88, clamp((raised - 32) / 50))
  return {
    pel: hips,
    grip: 'flat',
    palm: (s) => [0, -1, -s * 0.5],
    arm: (s) => [
      [sin(arms), -cos(arms), s * 0.05],
      [sin(arms + 6), -cos(arms + 6), -s * 0.04],
    ],
    elbow: (s) => [0, -1, s],
    foot: (s) => (s > 0 ? plant(s, [0, 0, 0.05], { out: 8 }) : { ankle: sum(hips, [0, 0, -0.088], mul([sin(raised), -cos(raised), -0.03], 0.856)), point: 8 }),
    // the knee stays over the toes, also where the hips are far behind the foot
    knee: (s) => (s > 0 ? [1, 0.75, 0.04] : [0, 1, 0]),
  }
}

/** Plates on a horn that sticks out of a sled at c to the side s. */
const loaded = (part: string, c: V, s: number, radius: number): Gear[] => [
  rod(part, c, add(c, [0, 0, s * 0.19]), 0.0145),
  ...[0.065, 0.107].map((z) => disc(part, add(c, [0, 0, s * z]), Z, radius, 0.02, 'plate', { dished: true })),
]

/** A leg press: the seat leans back, the sled with its foot plate runs on rails that climb at 45 degrees. */
function legPress(hips: V, lying: number, plateAt: V): Gear[] {
  const [part, sled] = ['leg press', 'sled']
  const push = lean(45)
  const across = lean(-45)
  const rail = (along: number, z: number) => sum(hips, mul(push, along), mul(across, -0.33), [0, 0, z])
  // the seat's own directions: up its back, and out of it towards the thighs
  const [up, out] = [lean(lying), front(lying)]
  const seat = (y: number, x: number, z = 0) => sum(hips, mul(up, y), mul(out, x), [0, 0, z])
  const seatAxes: Axes = [out, up, Z]
  const on = (across_: number, along: number, z: number) => sum(plateAt, mul(across, across_), mul(push, along), [0, 0, z])
  const sledAxes: Axes = [push, across, mul(Z, -1)]
  const runs = dot(sub(rail(0, 0), plateAt), across) // the rails, below the foot plate's middle
  const parts: Gear[] = [
    box(part, seat(0.33, -0.152), [0.035, 0.43, 0.17], 'pad', seatAxes, { r: 0.012 }),
    box(part, seat(-0.165, 0), [0.15, 0.035, 0.17], 'pad', seatAxes, { r: 0.012 }),
    box(part, seat(0.2, -0.215), [0.02, 0.4, 0.05], 'metal', seatAxes),
    rod(part, seat(0.5, -0.2), [-0.6, 0.03, 0], 0.02),
    rod(part, seat(-0.14, -0.2), [seat(-0.14, -0.2)[0], 0.02, 0], 0.02),
    box(part, [0.19, 0.02, 0], [0.78, 0.019, 0.025]),
    box(part, [-0.6, 0.02, 0], [0.025, 0.02, 0.335]),
    box(part, [0.983, 0.02, 0], [0.025, 0.02, 0.335]),
    box(sled, on(-0.02, 0.018, 0), [0.018, 0.24, 0.25], 'plate', sledAxes),
  ]
  for (const s of [-1, 1]) {
    const [low, high] = [rail(-0.235, s * 0.31), rail(1.06, s * 0.31)]
    const grip = seat(-0.075, 0.075, s * 0.27)
    parts.push(
      rod(part, low, high, 0.017),
      rod(part, high, [high[0], 0.02, high[2]], 0.02),
      box(part, [0.19, 0.02, s * 0.31], [0.815, 0.02, 0.025]),
      rod(part, add(grip, mul(out, -0.062)), add(grip, mul(out, 0.07)), 0.0145),
      rod(part, add(grip, mul(out, -0.062)), [grip[0] - 0.062 * out[0], 0.04, grip[2]], 0.012),
      // a long carriage: two collars on the rail, a beam between them, an upright and a brace to the foot plate
      ...[-0.17, 0.09].map((along) => rod(sled, on(runs, along - 0.045, s * 0.31), on(runs, along + 0.045, s * 0.31), 0.028, 'metal', { joins: [part] })),
      box(sled, on(runs + 0.045, -0.04, s * 0.31), [0.17, 0.02, 0.018], 'metal', sledAxes, { joins: [part] }),
      box(sled, on(runs / 2 + 0.02, 0.05, s * 0.27), [0.022, -runs / 2 + 0.02, 0.022], 'metal', sledAxes, { joins: [part] }),
      rod(sled, on(runs + 0.05, -0.18, s * 0.3), on(-0.2, 0.03, s * 0.27), 0.013),
      ...loaded(sled, on(-0.31, 0.05, s * 0.29), s, 0.14),
    )
  }
  return parts
}

/** A hack squat: the back rests on a sled that runs on rails leaning back; shoulder rests push it up. */
function hackSquat(k: Skeleton, lying: number, stand: V, slope: number): Gear[] {
  const [part, sled] = ['hack squat', 'sled']
  const [up, out] = [lean(lying), front(lying)]
  const axes: Axes = [out, up, Z]
  const on = (x: number, y: number, z: number) => k.B(x, y, z)
  // a rail's points: on the line behind the pad, at a height over the floor
  const behind = -0.235
  const rail = (height: number, z: number): V => {
    const start = k.B(behind, 0, z)
    return add(start, mul(up, (height - start[1]) / up[1]))
  }
  const plateUp = lean(-slope)
  const plateAhead = front(-slope)
  const parts: Gear[] = [
    box(part, sum(stand, mul(plateAhead, 0.08), mul(plateUp, -0.015)), [0.24, 0.015, 0.3], 'plate', [plateAhead, plateUp, Z]),
    box(sled, on(-0.145, 0.365, 0), [0.03, 0.355, 0.16], 'pad', axes, { r: 0.012 }),
    box(sled, on(-0.185, 0.36, 0), [0.014, 0.3, 0.1], 'metal', axes),
  ]
  const front0 = sum(stand, mul(plateAhead, 0.28), mul(plateUp, -0.022))
  const near = sum(stand, mul(plateAhead, -0.12), mul(plateUp, -0.022))
  for (const s of [-1, 1]) {
    const [low, high] = [rail(0.05, s * 0.27), rail(1.32, s * 0.27)]
    parts.push(
      rod(part, low, high, 0.018),
      rod(part, high, [high[0], 0.02, high[2]], 0.02),
      box(part, [(high[0] + front0[0]) / 2, 0.022, s * 0.27], [(front0[0] - high[0]) / 2 + 0.03, 0.022, 0.025]),
      rod(part, [front0[0], 0.03, s * 0.27], [front0[0], front0[1], s * 0.27], 0.018),
      ...[0, 0.55].map((y) => rod(sled, on(behind, y, s * 0.27), on(behind, y + 0.12, s * 0.27), 0.028, 'metal', { joins: [part] })),
      ...[0.06, 0.61].map((y) => rod(sled, on(behind + 0.01, y, 0), on(behind + 0.01, y, s * 0.27), 0.014, 'metal', { joins: [part] })),
      // the foot plate's near edge stands on the frame too
      rod(part, [near[0], 0.03, s * 0.2], [near[0], near[1], s * 0.2], 0.018),
      // the shoulder rest and the handle below it, beside the shoulder
      rod(sled, on(-0.16, 0.586, s * 0.14), on(0.06, 0.586, s * 0.14), 0.04, 'pad'),
      rod(sled, on(0.05, 0.586, s * 0.14), on(0.12, 0.575, s * 0.25), 0.012),
      rod(sled, on(0.12, 0.575, s * 0.25), on(0.24, 0.425, s * 0.25), 0.0145),
      rod(sled, on(behind, 0.12, s * 0.3), on(behind, 0.55, s * 0.3), 0.012, 'metal', { joins: [part] }),
      ...loaded(sled, on(behind, 0.33, s * 0.3), s, 0.19),
    )
  }
  parts.push(
    box(part, [near[0], 0.022, 0], [0.025, 0.022, 0.25]),
    box(part, [rail(1.32, 0)[0], 0.022, 0], [0.025, 0.022, 0.25]),
    rod(part, rail(1.32, -0.27), rail(1.32, 0.27), 0.018),
  )
  return parts
}

/**
 * A leg extension: the lever turns about the knees and lifts the stack behind the seat by a cable that winds on its cam.
 * `raised`: degrees since the start; `roller`: the middle of the pad on the shins.
 */
function legExtension(knee: V, seatTop: number, lying: number, raised: number, roller: V): Gear[] {
  const [part, lever] = ['leg extension', 'lever']
  const side = -0.3 // the works are on the far side, so the knees stay in sight
  const R = 0.12
  const cam: V = [knee[0], knee[1], side]
  const wound = arc([cam[0], cam[1] - R, side], cam, Z, 20 + raised, 16).reverse()
  const back = -0.62
  const wheel = 0.05
  const low: V = [back + 0.12 + wheel, cam[1] - R + wheel, side]
  const topY = 1.42
  const top: V = [back + 0.06, topY, side]
  const stack = weightStack([back, 0, side], 0.012 + (R * raised * Math.PI) / 180, { across: Z, height: topY + 0.07, part })
  const up = lean(lying)
  const out = front(lying)
  const parts: Gear[] = [
    // seat and back
    box(part, [0.145, seatTop - 0.035, 0], [0.19, 0.035, 0.19], 'pad', undefined, { r: 0.014 }),
    box(part, sum([0, seatTop, 0], mul(up, 0.41), mul(out, -0.124)), [0.035, 0.3, 0.18], 'pad', [out, up, Z], { r: 0.014 }),
    box(part, [0.02, seatTop - 0.09, 0], [0.32, 0.018, 0.04]),
    box(part, [-0.02, (seatTop - 0.1) / 2, 0], [0.03, (seatTop - 0.1) / 2, 0.03]),
    rod(part, sum([0, seatTop, 0], mul(up, 0.4), mul(out, -0.165)), [-0.2, seatTop - 0.09, 0], 0.018),
    box(part, [-0.14, 0.02, 0], [0.5, 0.02, 0.03]),
    box(part, [0.33, 0.02, 0], [0.03, 0.02, 0.28]),
    box(part, [back, 0.012, side / 2], [0.1, 0.012, 0.3]),
    // the pivot, on an arm from the seat's frame
    box(part, [0.32, seatTop - 0.09, side / 2], [0.025, 0.018, -side / 2]),
    rod(part, [0.32, seatTop - 0.09, side + 0.035], [cam[0], cam[1], side + 0.035], 0.016),
    rod(lever, [cam[0], cam[1], side - 0.03], [cam[0], cam[1], side + 0.075], 0.014, 'metal', { joins: [part] }),
    disc(lever, cam, Z, R - 0.004, 0.012, 'plate', { joins: [part, 'cable'] }),
    // the lever and its roller, just above the feet
    rod(lever, [cam[0], cam[1], side + 0.065], [roller[0], roller[1], side + 0.065], 0.016),
    rod(lever, [roller[0], roller[1], side + 0.05], [roller[0], roller[1], 0.19], 0.01),
    rod(lever, [roller[0], roller[1], -0.17], [roller[0], roller[1], 0.18], 0.045, 'pad'),
    // the stack's tower with its wheels
    ...stack.gear,
    disc('wheel', low, Z, wheel - 0.002, 0.009, 'plate', { joins: ['cable', part] }),
    disc('wheel', top, Z, 0.058, 0.009, 'plate', { joins: ['cable', part] }),
    rod(part, [low[0], low[1], side - 0.05], [low[0], low[1], side + 0.05], 0.008, 'metal', { joins: ['wheel'] }),
    rod(part, [low[0], 0.02, side + 0.05], [low[0], topY + 0.07, side + 0.05], 0.014, 'metal'),
    box(part, [(back + low[0]) / 2, topY + 0.08, side], [0.14, 0.014, 0.12], 'metal'),
  ]
  for (const s of [-1, 1])
    parts.push(
      rod(part, [-0.02, seatTop + 0.008, s * 0.235], [0.15, seatTop + 0.008, s * 0.235], 0.0145),
      rod(part, [0.14, seatTop + 0.008, s * 0.235], [0.14, seatTop - 0.09, s * 0.235], 0.012),
      rod(part, [0.14, seatTop - 0.09, s * 0.235], [0.14, seatTop - 0.09, 0], 0.012),
    )
  parts.push(
    line(
      'cable',
      [...wound, ...arc([low[0], low[1] - wheel, side], low, Z, -90, 8), ...arc([low[0] - wheel, topY, side], top, Z, 180, 14), stack.top],
      0.0042,
      'cable',
      { taut: true, joins: ['wheel', 'stack', part, lever] },
    ),
  )
  return parts
}

export const squats: Record<string, Move> = {
  'back-squat': {
    kind: 'rep',
    yaw: 38,
    main: ['quads', 'glutes'],
    help: [],
    touch: { ...feetFlat, 'upper back': 'barbell' },
    pose(t) {
      const p = mix(6, 43, t)
      const x = 0.035 // the bar stays over the middle of the feet
      return {
        ...wide(),
        pel: [x + 0.1325 * cos(p) - 0.497 * sin(p), mix(0.918, 0.455, t), 0],
        p,
        head: p * 0.4,
        blade: -4,
        palm: () => [1, 0, 0],
        axis: () => Z,
        hand: (s, k) => k.B(-0.1325, 0.497, s * 0.37),
        elbow: (s) => [-0.55, -1, s * 0.1],
        gear: (k) => barbell(k.B(-0.1325, 0.497, 0)),
      }
    },
  },
  'goblet-squat': {
    kind: 'rep',
    yaw: 42,
    main: ['quads', 'glutes'],
    help: [],
    touch: { ...feetFlat, 'hand L': 'dumbbell', 'hand R': 'dumbbell' },
    pose(t) {
      const p = mix(3, 27, t)
      const up = lean(p * 0.75)
      const ahead: V = [up[1], -up[0], 0]
      const size = 1.15
      /** A point about the middle of the dumbbell's upper head, which rests against the breastbone. */
      const head = (k: Skeleton, x: number, y: number, z: number): V => sum(k.B(0.187, 0.42, 0), mul(ahead, x), mul(up, y), [0, 0, z])
      return {
        ...wide(20, 0.17),
        pel: [mix(-0.03, -0.19, t), mix(0.915, 0.43, t), 0],
        p,
        head: p * 0.4,
        // the hands cup the upper head from below, one on each side of the handle
        grip: 'flat',
        palm: (s) => add(up, [0, 0, -s * 0.75]),
        point: (s) => sum(ahead, mul(up, 0.15), [0, 0, -s * 0.12]),
        fingers: [10, 22, 15],
        hand: (s, k) => head(k, -0.085, -0.086, s * 0.064),
        elbow: (s) => [0, -1, s * 0.3],
        gear: (k) => dumbbell(head(k, 0, -(0.067 + 0.045 * size), 0), up, { kg: 18, size }),
      }
    },
  },
  'bodyweight-squat': {
    kind: 'rep',
    yaw: 38,
    main: ['quads', 'glutes'],
    help: [],
    touch: feetFlat,
    pose(t) {
      const p = mix(3, 38, t)
      const raised = mix(35, 86, t) // the arms come up as the hips go back
      return {
        ...wide(),
        pel: [mix(-0.01, -0.22, t), mix(0.92, 0.42, t), 0],
        p,
        head: p * 0.4,
        grip: 'flat',
        palm: (s) => [0, -1, -s * 0.5],
        arm: (s) => [
          [sin(raised), -cos(raised), s * 0.05],
          [sin(raised + 6), -cos(raised + 6), -s * 0.04],
        ],
        elbow: (s) => [0, -1, s],
        gear: () => [],
      }
    },
  },
  'front-squat': {
    kind: 'rep',
    yaw: 42,
    main: ['quads'],
    help: ['glutes'],
    touch: { ...feetFlat, 'shoulder L': 'barbell', 'shoulder R': 'barbell' },
    pose(t) {
      const p = mix(1, 24, t)
      const bar: [number, number] = [0.097, 0.558]
      return {
        ...wide(),
        pel: [mix(-0.03, -0.17, t), mix(0.918, 0.43, t), 0],
        p,
        head: p * 0.3,
        blade: 6,
        drop: -0.015,
        // the bar lies on the shoulders; the hands only keep it there, bent back under it
        palm: () => lean(p),
        axis: () => Z,
        point: (s) => add(mul(front(p), -1), add(mul(lean(p), -0.35), [0, 0, -s * 0.15])),
        hand: (s, k) => k.B(bar[0], bar[1], s * 0.29),
        elbow: (s) => add(front(p), [0, 0, s * 0.4]),
        gear: (k) => barbell(k.B(bar[0], bar[1], 0)),
      }
    },
  },
  'leg-press': {
    kind: 'rep',
    yaw: -16,
    pitch: 12,
    main: ['quads'],
    help: ['glutes'],
    touch: {
      hips: 'leg press',
      'low back': 'leg press',
      'upper back': 'leg press',
      head: 'leg press',
      'hand L': 'leg press',
      'hand R': 'leg press',
      'ball L': 'sled',
      'ball R': 'sled',
      'heel L': 'sled',
      'heel R': 'sled',
    },
    pose(t) {
      const hips: V = [0, 0.44, 0]
      const p = -53
      const [push, across] = [lean(45), lean(-45)]
      const plateAt = sum(hips, mul(push, mix(0.835, 0.615, t) + 0.073), mul(across, 0.1))
      return {
        pel: hips,
        p,
        head: p - 4,
        nod: -0.007,
        palm: (s) => [0, 0, -s],
        axis: () => front(p),
        hand: (s) => sum(hips, mul(lean(p), -0.075), mul(front(p), 0.075), [0, 0, s * 0.27]),
        elbow: (s) => [-0.6, -1, s * 0.8],
        foot: (s) => plant(s, add(plateAt, [0, 0, s * 0.13]), { ahead: across, up: mul(push, -1), out: 6 }),
        knee: (s) => [-1, 1, s * 0.12],
        gear: () => legPress(hips, p, plateAt),
      }
    },
  },
  'leg-extension': {
    kind: 'lift',
    rest: 0.9,
    yaw: 36,
    main: ['quads'],
    help: [],
    touch: {
      hips: 'leg extension',
      'low back': 'leg extension',
      'upper back': 'leg extension',
      'thigh L': 'leg extension',
      'thigh R': 'leg extension',
      'hand L': 'leg extension',
      'hand R': 'leg extension',
      'shin L': 'lever',
      'shin R': 'lever',
    },
    pose(t) {
      const seatTop = 0.5
      const hips: V = [0, seatTop + 0.119, 0]
      const p = -14
      const raised = 95 * t
      const angle = -95 + raised // of the shins: -90 straight down, 0 level
      const shin: V = [cos(angle), sin(angle), 0]
      const up: V = [-shin[1], shin[0], 0] // out of the shins' front
      const knee: V = [0.43, hips[1], 0]
      const roller = sum(knee, mul(shin, 0.345), mul(up, 0.085))
      return {
        pel: hips,
        p,
        head: -4,
        palm: (s) => [0, 0, -s],
        axis: () => [1, 0, 0],
        hand: (s) => [0.055, seatTop + 0.008, s * 0.235],
        elbow: (s) => [-1, 0, s * 0.5],
        leg: () => [[1, 0, 0], shin],
        knee: () => [0, 1, 0],
        flex: 12,
        gear: () => legExtension(knee, seatTop, p, raised, roller),
      }
    },
  },
  'hack-squat': {
    kind: 'rep',
    yaw: 24,
    main: ['quads'],
    help: ['glutes'],
    touch: {
      hips: 'sled',
      'low back': 'sled',
      'upper back': 'sled',
      head: 'sled',
      'shoulder L': 'sled',
      'shoulder R': 'sled',
      'hand L': 'sled',
      'hand R': 'sled',
      'ball L': 'hack squat',
      'ball R': 'hack squat',
      'heel L': 'hack squat',
      'heel R': 'hack squat',
    },
    pose(t) {
      const p = -40
      const slope = 24 // of the foot plate
      const stand: V = [0.35, 0.2, 0]
      const ankle = add(stand, mul(lean(-slope), 0.073))
      return {
        pel: sum(ankle, mul(front(p), -0.2), mul(lean(p), mix(0.8, 0.4, t))),
        p,
        head: p - 2,
        nod: 0.004,
        palm: (s) => [0, 0, -s],
        axis: () => add(front(p), mul(lean(p), -1.25)),
        hand: (s, k) => k.B(0.184, 0.495, s * 0.25),
        elbow: (s) => [0.4, -1, s * 0.5],
        foot: (s) => plant(s, add(stand, [0, 0, s * 0.13]), { ahead: front(-slope), up: lean(-slope), out: 10 }),
        knee: (s) => [1, 1, s * 0.2],
        gear: (k) => hackSquat(k, p, stand, slope),
      }
    },
  },
  'band-squat': {
    kind: 'rep',
    yaw: 40,
    main: ['quads', 'glutes'],
    help: [],
    touch: feetFlat,
    pose(t) {
      const p = mix(3, 33, t)
      return {
        ...wide(12, 0.19),
        pel: [mix(-0.01, -0.21, t), mix(0.915, 0.45, t), 0],
        p,
        head: p * 0.4,
        rad: 0.008,
        palm: (s) => [-0.6, 0, -s],
        axis: (s) => norm([0, 1, s * 0.25]),
        hand: (s, k) => k.B(0.1, 0.475, s * 0.295),
        elbow: (s) => [0, -1, s * 0.6],
        gear: (k) => {
          // from one hand down beside the knee, under the middle of both feet and up to the other hand
          const end = (i: 0 | 1, s: Side): V[] => {
            const a = k.hold[s].axis
            return [add(k.hands[i], mul(a, 0.055)), k.hands[i], add(k.hands[i], mul(a, -0.05)), [0.05, 0.012, s * 0.26], [0.05, 0.003, s * 0.235]]
          }
          return [band([...end(0, -1), ...end(1, 1).reverse()], 1.5, { across: [1, 0, 0] })]
        },
      }
    },
  },
  'pistol-squat': {
    kind: 'rep',
    yaw: 32,
    main: ['quads', 'glutes'],
    help: ['abs', 'obliques'],
    one: 1,
    touch: { 'ball R': 'floor', 'heel R': 'floor' },
    pose(t) {
      return {
        ...oneLegged([table([0, -0.075, -0.14, -0.188, -0.208], t), mix(0.92, 0.37, t), 0.042], mix(38, 91, t)),
        p: mix(4, 34, t),
        bend: mix(0, 22, t),
        head: mix(2, 22, t),
        gear: () => [],
      }
    },
  },
  'box-pistol': {
    kind: 'rep',
    yaw: 32,
    main: ['quads', 'glutes'],
    help: ['abs', 'obliques'],
    one: 1,
    touch: { 'ball R': 'floor', 'heel R': 'floor', hips: [['box', 1, 1]] },
    pose(t) {
      return {
        ...oneLegged([mix(0, -0.25, t), mix(0.92, 0.535, t), 0.042], mix(32, 80, t)),
        p: mix(4, 36, t),
        bend: mix(0, 10, t),
        head: mix(2, 20, t),
        gear: () => step([-0.4, 0, 0], 0.42, [0.2, 0.22], 'box'),
      }
    },
  },
  'sissy-squat': {
    kind: 'rep',
    yaw: 24,
    main: ['quads'],
    help: [],
    held: 'the post in its left hand',
    touch: { 'ball L': 'floor', 'ball R': 'floor', 'hand L': 'post', 'hand R': 'chest' },
    pose(t) {
      const back = mix(0, -36, t) // knees, hips and shoulders in one line
      const shin = mix(4, 62, t)
      const lift = mix(18, 55, t)
      const post: V = [0.24, 0, -0.33]
      const foot = (s: number) => onBall(s > 0 ? 1 : -1, [0, 0, s * 0.095], lift)
      return {
        pel: sum(foot(1).ankle, mul(lean(shin), 0.43), mul(lean(back), 0.43), [0, 0, -0.095]),
        p: back,
        head: back * 0.7,
        rad: (s) => (s < 0 ? 0.022 : 0.0145),
        grip: (s) => (s < 0 ? 'bar' : 'flat'),
        palm: (s) => (s < 0 ? [0, 0, 1] : mul(front(back), -1)),
        axis: (s) => (s < 0 ? [0, 1, 0] : undefined),
        // the free hand lies on the chest
        point: (s) => (s < 0 ? undefined : add(mul(lean(back), 0.45), [0, 0, -1])),
        hand: (s, k) => (s < 0 ? [post[0], 1.08, post[2]] : k.B(0.125, 0.36, 0.06)),
        elbow: (s) => (s < 0 ? [-0.2, -1, -0.5] : add(mul(lean(back), -1), [0, 0, 0.5])),
        foot,
        knee: () => [1, 0, 0],
        gear: () => [
          rod('post', [post[0], 0.01, post[2]], [post[0], 1.55, post[2]], 0.022),
          // bolted to the floor, so it holds what leans on it
          disc('post', [post[0], 0.006, post[2]], Y, 0.12, 0.006, 'metal'),
          ...[45, 135, 225, 315].map((turn) => disc('post', [post[0] + 0.088 * cos(turn), 0.018, post[2] + 0.088 * sin(turn)], Y, 0.014, 0.008, 'plate')),
        ],
      }
    },
  },
  'wall-sit': {
    kind: 'hold',
    yaw: 34,
    main: ['quads'],
    help: ['glutes'],
    touch: { ...feetFlat, hips: 'wall', 'low back': 'wall', 'upper back': 'wall', head: 'wall' },
    pose(t) {
      return {
        pel: [0, 0.5, 0],
        p: -1.05,
        head: -1,
        nod: 0.003,
        breath: t,
        grip: 'flat',
        palm: (s) => [0, 0, -s],
        arm: (s) => [
          [0.02, -1, s * 0.16],
          [0.08, -1, s * 0.02],
        ],
        foot: (s) => plant(s, [0.42, 0, s * 0.11], { out: 5 }),
        knee: () => [0, 1, 0],
        gear: () => wall(-0.122, 1, { height: 1.5, width: 1.3 }),
      }
    },
  },
}
