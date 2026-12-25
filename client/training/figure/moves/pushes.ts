import { adjustableBench, arc, barbell, bench, box, cableStation, disc, dumbbell, handle, line, rod, tilted, weightStack } from '../gear.ts'
import { solve } from '../skeleton.ts'
import { plant } from '../stance.ts'
import type { Gear, Move, Pose, Side, Skeleton } from '../types.ts'
import { D, type V, X, Y, Z, add, cos, cross, lean, mix, mul, norm, reject, sin, sub, sum } from '../vec.ts'

const chestPress = { main: ['chest'], help: ['triceps', 'Deltoid, front'] }
const chestFly = { main: ['chest'], help: ['Deltoid, front'] }
const feet: Move['touch'] = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' }
const both: Side[] = [-1, 1]

// ---------------------------------------------------------------- lying on a bench

const benchTop = 0.44
/** On the back on a flat bench, the feet flat on the floor beside it: the hips are over x = 0, the head is towards -x. */
const lying: Pick<Pose, 'pel' | 'p' | 'head' | 'nod' | 'foot' | 'knee'> = {
  pel: [0, benchTop + 0.143, 0],
  p: -93,
  head: -91,
  nod: -0.003,
  foot: (s) => plant(s, [0.42, 0, s * 0.25], { out: 14 }),
  knee: (s) => [0.6, 1, s * 0.35],
}
const lyingTouch: Move['touch'] = { hips: 'bench', 'upper back': 'bench', head: 'bench', ...feet }
const flatBench = () => bench([-0.4, 0, 0], { top: benchTop })

/** Leaning back on a bench at 30 degrees, the hips in the corner of seat and back. */
const inclineSeat: V = [0.126, 0.45, 0]
const inclined: typeof lying = {
  pel: [0, 0.592, 0],
  p: -63,
  head: -61,
  nod: -0.003,
  foot: (s) => plant(s, [0.44, 0, s * 0.25], { out: 14 }),
  knee: (s) => [0.6, 1, s * 0.35],
}
const inclineBench = () => adjustableBench(inclineSeat, 30)

/** Uprights behind the head, joined to the bench; the bar rests in their hooks, open to the top, between sets. */
function uprights(x: number, hook: number, benchEnd: number): Gear[] {
  const middle = (x + benchEnd) / 2
  const parts = [box('bench', [middle, 0.05, 0], [Math.abs(x - middle), 0.02, 0.03]), box('bench', [x, 0.05, 0], [0.03, 0.02, 0.48])]
  for (const s of both)
    parts.push(
      box('bench', [x, hook / 2 + 0.03, s * 0.48], [0.025, hook / 2 + 0.03, 0.025]),
      box('bench', [x + 0.03, 0.014, s * 0.48], [0.2, 0.014, 0.03]),
      box('bench', [x + 0.055, hook, s * 0.48], [0.04, 0.008, 0.02]),
      box('bench', [x + 0.09, hook + 0.022, s * 0.48], [0.007, 0.03, 0.02]),
    )
  return parts
}

/** Where the bar is between `from`, over the shoulders, and `to`, on the chest. */
const barAt = (from: V, to: V, t: number): V =>
  // off the chest it goes towards the shoulders first and then straight up: a slight curve
  [mix(from[0], to[0], t ** 1.4), mix(from[1], to[1], t), 0]

/** A dumbbell in each hand, lying in the fist as the hand is turned. */
const dumbbells = (k: Skeleton, kg: number): Gear[] => both.flatMap((s, i) => dumbbell(k.hands[i], k.hold[s].axis, { kg }))

/** An arm opened by `open` degrees from straight in front of the chest to the side, its elbow bent a little all the time. */
function flyArm(s: Side, open: number, bend: number, along: V, ahead: V): { arm: [V, V]; palm: V } {
  const to = (angle: number): V => add(mul(ahead, cos(angle)), [0, 0, s * sin(angle)])
  return { arm: [add(to(open), along), add(to(open - bend), along)], palm: to(open - bend - 90) }
}

/** The two high pulleys of the cable fly, and the figure between them; the handles hang on the cables, so they lie across them. */
const pulley = (s: Side): V => [-0.12, 1.78, s * 1.1]
const cableFly = (t: number): Pose => {
  const wing = (s: Side) => flyArm(s, mix(96, 4, t), 28, [0, mix(-0.15, -0.32, t), 0], X)
  return {
    pel: [0, 0.885, 0],
    p: 12,
    head: 6,
    blade: mix(-9, 4, t),
    drop: 0.012,
    arm: (s) => wing(s).arm,
    palm: (s) => add(wing(s).palm, [0, mix(-1.1, -0.35, t), 0]),
    axis: (s, k) => {
      const { o, X: palm, Y: fingers } = k.F[`W${s}`]
      return norm(reject(cross(fingers, palm), norm(sub(pulley(s), add(o, mul(fingers, 0.075))))))
    },
    foot: (s) => (s > 0 ? plant(s, [0.27, 0, s * 0.11], { out: 5 }) : plant(s, [-0.3, 0, s * 0.12], { out: 12, heel: 24 })),
    knee: (s) => [1, 0.1, s * 0.12],
    gear: () => [],
  }
}
/** Its start, arms open: what the cables' pull is counted from. */
let open: Skeleton | undefined
const cableFlyOpen = () => (open ??= solve(cableFly(0)))

// ---------------------------------------------------------------- machines

/** The frame round a machine's weight stack: the cable comes to the wheel on its top from ahead or from below, and goes down to the stack. */
const column = { x: -0.72, wheel: 0.05 }
function stackFrame(lift: number, height: number): { gear: Gear[]; top: V } {
  const stack = weightStack([column.x, 0, 0], 0.012 + lift, { height, part: 'machine' })
  const gear = [...stack.gear, box('machine', [column.x, height, 0], [0.09, 0.02, 0.21]), box('machine', [column.x, 0.015, 0], [0.16, 0.015, 0.24])]
  for (const s of both) gear.push(rod('machine', [column.x, 0.02, s * 0.185], [column.x, height, s * 0.185], 0.022))
  return { gear, top: stack.top }
}

/** The seat of a machine, its top at `top`, with a back pad leaning back by so many degrees behind hips at x = 0. */
function machineSeat(top: number, back: number): Gear[] {
  const up = lean(-back)
  const behind: V = [-cos(back), -sin(back), 0]
  const middle = sum([0, top + 0.13, 0], mul(up, 0.36), mul(behind, 0.121 + 0.035))
  const foot = sum(middle, mul(up, -0.42), mul(behind, 0.055))
  const parts = [
    box('machine', [0.08, top - 0.035, 0], [0.2, 0.035, 0.17], 'pad', tilted(0), { r: 0.014 }),
    box('machine', middle, [0.035, 0.36, 0.14], 'pad', tilted(-back), { r: 0.014 }),
    box('machine', [-0.18, 0.02, 0], [0.55, 0.02, 0.03]),
  ]
  for (const s of both)
    parts.push(
      rod('machine', [0.1, 0.03, s * 0.09], [0.1, top - 0.06, s * 0.09], 0.018),
      rod('machine', [foot[0], 0.03, s * 0.09], [foot[0], foot[1], s * 0.09], 0.018),
      rod('machine', [foot[0], foot[1], s * 0.09], sum(middle, mul(up, 0.2), mul(behind, 0.05), [0, 0, s * 0.09]), 0.018),
      rod('machine', [foot[0], top - 0.09, s * 0.09], [0.24, top - 0.09, s * 0.09], 0.014),
    )
  return parts
}

/** The chest press: two levers on an axle under the seat; a cam on it winds up the cable that lifts the weights behind. */
const press = { axle: [0.3, 0.25, 0] as V, radius: 0.725, from: -15.5, to: 17, cam: 0.1, side: 0.47 }
const pressHandle = (t: number): V => add(press.axle, mul(lean(mix(press.from, press.to, t)), press.radius))
function chestPressMachine(t: number): Gear[] {
  const { axle, cam, side } = press
  const turned = mix(press.from, press.to, t) - press.from
  const grip = pressHandle(t)
  const height = 1.5
  const { gear, top } = stackFrame(turned * D * cam, height)
  // over the cam's top to the back, under a low wheel, up, over the top wheel and down to the stack
  const wheel = 0.05
  const topWheel = 0.09
  const upAt = column.x + 2 * topWheel
  const low: V = [upAt + wheel, axle[1] + cam + wheel, 0]
  const high: V = [column.x + topWheel, height - 0.13, 0]
  gear.push(
    ...machineSeat(0.46, 10),
    box('machine', [axle[0], axle[1] / 2, 0], [0.025, axle[1] / 2, 0.045], 'metal', tilted(0), { joins: ['lever'] }),
    box('machine', [0.33, 0.02, 0], [0.04, 0.02, 0.3]),
    disc('pulley', low, Z, wheel, 0.009, 'plate', { joins: ['cable', 'machine'] }),
    disc('pulley', high, Z, topWheel, 0.009, 'plate', { joins: ['cable', 'machine'] }),
    rod('machine', [high[0], high[1], 0], [column.x, height, 0], 0.012, 'metal', { joins: ['pulley', 'cable'] }),
    rod('machine', [low[0], 0.03, 0.02], [low[0], low[1], 0.02], 0.012, 'metal', { joins: ['pulley', 'cable'] }),
    line(
      'cable',
      [
        top,
        ...arc(add(high, [-topWheel, 0, 0]), high, Z, -180, 10),
        ...arc(add(low, [-wheel, 0, 0]), low, Z, 90, 6),
        ...arc(add(axle, [0, cam, 0]), axle, Z, -(40 + turned), 8),
      ],
      0.004,
      'cable',
      { taut: true, joins: ['pulley', 'lever', 'stack', 'machine'] },
    ),
    disc('lever', axle, Z, cam, 0.016, 'metal', { joins: ['machine'] }),
    rod('lever', add(axle, [0, 0, -side]), add(axle, [0, 0, side]), 0.019, 'metal', { joins: ['machine'] }),
  )
  for (const s of both)
    gear.push(
      rod('lever', add(axle, [0, 0, s * side]), add(grip, [0, 0, s * side]), 0.019),
      rod('lever', add(grip, [0, 0, s * side]), add(grip, [0, 0, s * 0.26]), 0.0145),
    )
  return gear
}

/** The fly machine: an arm a side that turns about an upright pivot over the shoulder and hangs a handle in front of it. */
const fly = { x: -0.035, z: 0.165, height: 1.46, radius: 0.59, from: 6, to: 101, cam: 0.085 }
/** Where the handle is, seen from above: `from` degrees ahead of straight out to the side, to in front of the chest. */
const flyHandle = (s: Side, t: number, y: number): V => {
  const a = mix(fly.from, fly.to, t)
  return [fly.x + fly.radius * sin(a), y, s * (fly.z + fly.radius * cos(a))]
}
function flyMachine(t: number, hands: number): Gear[] {
  const { x, z, height, cam } = fly
  const turned = mix(fly.from, fly.to, t) - fly.from
  const camAt = height + 0.05
  const { gear, top } = stackFrame(turned * D * cam, camAt + 0.09)
  const wheel = 0.05
  const near = 0.05
  const over: V = [column.x + wheel, camAt - wheel, 0]
  gear.push(
    ...machineSeat(0.46, 6),
    box('machine', [(column.x + x) / 2, camAt + 0.05, 0], [(x - column.x) / 2 + 0.03, 0.02, 0.025]),
    box('machine', [x, camAt + 0.05, 0], [0.03, 0.02, z + 0.03]),
    rod('machine', [over[0], over[1], -near - 0.02], [over[0], over[1], near + 0.02], 0.008, 'metal', { joins: ['pulley', 'cable'] }),
    rod('machine', over, [over[0], camAt + 0.05, 0], 0.01),
    rod('stack', add(top, [0, 0, -near]), add(top, [0, 0, near]), 0.008, 'metal', { joins: ['cable', 'machine'] }),
  )
  for (const s of both) {
    const pivot: V = [x, camAt, s * z]
    // the cable leaves the cam on its outer side, winds round its front as the arm closes, and runs back to the wheel
    const wheelTop: V = [over[0], camAt, s * near]
    const back = sub(wheelTop, pivot)
    const distance = Math.hypot(back[0], back[2])
    const towards = Math.atan2(back[0], s * back[2]) / D
    const leaves = towards - Math.acos(cam / distance) / D
    const onCam = (angle: number): V => add(pivot, [cam * sin(angle), 0, s * cam * cos(angle)])
    const outside = Math.abs(((leaves + 540) % 360) - 180) < 90 ? leaves : towards + Math.acos(cam / distance) / D
    const grip = flyHandle(s, t, height)
    gear.push(
      disc('pulley', [over[0], over[1], s * near], Z, wheel, 0.008, 'plate', { joins: ['cable', 'machine'] }),
      line(
        'cable',
        [
          add(top, [0, 0, s * near]),
          ...arc(add(over, [-wheel, 0, s * near]), add(over, [0, 0, s * near]), Z, -90, 8),
          ...Array.from({ length: 11 }, (_, i) => onCam(outside + ((30 + turned) * i) / 10)),
        ],
        0.004,
        'cable',
        { taut: true, joins: ['pulley', 'lever', 'stack', 'machine', 'cable'] },
      ),
      disc('lever', pivot, Y, cam, 0.014, 'metal', { joins: ['machine'] }),
      rod('lever', [x, height - 0.02, s * z], [x, camAt + 0.06, s * z], 0.02, 'metal', { joins: ['machine'] }),
      rod('lever', [x, height, s * z], grip, 0.019),
      rod('lever', grip, [grip[0], hands + 0.09, grip[2]], 0.017),
      rod('lever', [grip[0], hands + 0.1, grip[2]], [grip[0], hands - 0.085, grip[2]], 0.0145),
    )
  }
  return gear
}
const sitting = (lean: number): Pick<Pose, 'pel' | 'p' | 'head' | 'nod' | 'foot' | 'knee'> => ({
  pel: [0, 0.59, 0],
  p: -lean,
  head: -lean * 0.3,
  foot: (s) => plant(s, [0.46, 0, s * 0.2], { out: 10 }),
  knee: (s) => [0.6, 1, s * 0.25],
})
const machineTouch: Move['touch'] = { hips: 'machine', 'upper back': 'machine', ...feet }

export const pushes: Record<string, Move> = {
  'bench-press': {
    kind: 'rep',
    yaw: 60,
    pitch: 24,
    ...chestPress,
    touch: { ...lyingTouch, chest: [['barbell', 1, 1]] },
    pose(t) {
      const c = barAt([-0.49, 1.15, 0], [-0.352, 0.69, 0], t)
      return {
        ...lying,
        blade: mix(-6, -11, t),
        drop: 0.01,
        palm: () => X,
        axis: () => Z,
        hand: (s) => add(c, [0, 0, s * 0.345]),
        // about 45 degrees from the trunk, the forearms upright under the bar
        elbow: (s) => [0.8, -1, s * 0.95],
        gear: () => [...flatBench(), ...uprights(-0.8, 1.05, -0.54), ...barbell(c)],
      }
    },
  },
  'incline-bench-press': {
    kind: 'rep',
    yaw: 60,
    pitch: 18,
    main: ['Pectoralis major, upper part', 'Pectoralis major'],
    help: ['Deltoid, front', 'triceps'],
    touch: { ...lyingTouch, chest: [['barbell', 1, 1]] },
    pose(t) {
      const c = barAt([-0.43, 1.408, 0], [-0.327, 0.911, 0], t)
      return {
        ...inclined,
        blade: mix(-6, -11, t),
        drop: 0.01,
        palm: () => X,
        axis: () => Z,
        hand: (s) => add(c, [0, 0, s * 0.345]),
        elbow: (s) => [0.45, -1, s * 0.95],
        gear: () => [...inclineBench(), ...uprights(-0.8, 1.3, -0.74), ...barbell(c, { kg: 50 })],
      }
    },
  },
  'close-grip-bench-press': {
    kind: 'rep',
    yaw: 55,
    pitch: 18,
    main: ['triceps'],
    help: ['chest', 'Deltoid, front'],
    touch: { ...lyingTouch, chest: [['barbell', 1, 1]] },
    pose(t) {
      // it comes over the lower chest early on the way down, so the forearms stay under it though the elbows are close
      const c: V = [mix(-0.48, -0.322, 1 - (1 - t) ** 2.2), mix(1.18, 0.687, t), 0]
      return {
        ...lying,
        blade: mix(-5, -10, t),
        drop: 0.01,
        palm: () => X,
        axis: () => Z,
        hand: (s) => add(c, [0, 0, s * 0.235]),
        // about 30 degrees from the trunk
        elbow: (s) => [0.9, -1, s * 0.55],
        gear: () => [...flatBench(), ...uprights(-0.8, 1.05, -0.54), ...barbell(c, { plate: 0.17, kg: 50 })],
      }
    },
  },
  'dumbbell-bench-press': {
    kind: 'rep',
    yaw: 52,
    pitch: 20,
    ...chestPress,
    touch: lyingTouch,
    pose(t) {
      return {
        ...lying,
        blade: mix(-5, -9, t),
        drop: 0.01,
        palm: (s) => [1, 0, -s * 0.35],
        axis: (s) => norm([0.35, 0, s]),
        hand: (s, k) => add(k.sh(s), [mix(0.01, 0.17, t), mix(0.619, 0.215, t), s * mix(0.03, 0.2, t)]),
        elbow: (s) => [0.75, -1, s],
        gear: (k) => [...flatBench(), ...dumbbells(k, 20)],
      }
    },
  },
  'incline-dumbbell-press': {
    kind: 'rep',
    yaw: 52,
    pitch: 16,
    main: ['Pectoralis major, upper part', 'Pectoralis major'],
    help: ['Deltoid, front', 'triceps'],
    touch: lyingTouch,
    pose(t) {
      return {
        ...inclined,
        blade: mix(-5, -10, t),
        drop: 0.01,
        palm: (s) => [1, 0, -s * 0.3],
        axis: (s) => norm([0.3, 0, s]),
        hand: (s, k) => add(k.sh(s), [mix(0.03, 0.13, t), mix(0.619, 0.17, t), s * mix(0.03, 0.2, t)]),
        elbow: (s) => [0.45, -1, s],
        gear: (k) => [...inclineBench(), ...dumbbells(k, 16)],
      }
    },
  },
  'dumbbell-floor-press': {
    kind: 'rep',
    rest: 0.9,
    yaw: 52,
    pitch: 22,
    ...chestPress,
    touch: { hips: 'floor', 'upper back': 'floor', head: 'floor', ...feet, 'elbow L': [['floor', 1, 1]], 'elbow R': [['floor', 1, 1]] },
    pose(t) {
      return {
        pel: [0, 0.143, 0],
        p: -93,
        head: -91,
        nod: -0.003,
        blade: mix(-3, -6, t),
        drop: 0.01,
        palm: (s) => [1, 0, -s * 0.35],
        axis: (s) => norm([0.35, 0, s]),
        hand: (s, k) => add(k.sh(s), [mix(0.01, 0.18, t), mix(0.619, 0.273, t), s * mix(0.03, 0.2, t)]),
        elbow: (s) => [0.75, -1, s],
        foot: (s) => plant(s, [0.46, 0, s * 0.15], { out: 8 }),
        knee: (s) => [0.6, 1, s * 0.12],
        gear: (k) => dumbbells(k, 18),
      }
    },
  },
  'dumbbell-fly': {
    kind: 'rep',
    yaw: 60,
    pitch: 22,
    ...chestFly,
    touch: lyingTouch,
    pose(t) {
      const wing = (s: Side) => flyArm(s, mix(7, 95, t), 28, [mix(0.02, 0.18, t), 0, 0], Y)
      return {
        ...lying,
        blade: mix(-2, -9, t),
        drop: 0.01,
        arm: (s) => wing(s).arm,
        palm: (s) => wing(s).palm,
        gear: (k) => [...flatBench(), ...dumbbells(k, 8)],
      }
    },
  },
  'cable-fly': {
    kind: 'lift',
    yaw: 60,
    pitch: 11,
    ...chestFly,
    touch: { 'ball R': 'floor', 'heel R': 'floor', 'ball L': 'floor' },
    pose(t) {
      return {
        ...cableFly(t),
        gear: (k) =>
          both.flatMap((s, i) => {
            const held = (k: Skeleton) => handle(k.hands[i], k.hold[s].axis, pulley(s), { half: 0.06 })
            return [...held(k).gear, ...cableStation(pulley(s), held(k).eye, held(cableFlyOpen()).eye, { facing: [0, 0, -s], height: 1.94 })]
          }),
      }
    },
  },
  'machine-chest-press': {
    kind: 'lift',
    yaw: 38,
    pitch: 14,
    ...chestPress,
    touch: machineTouch,
    pose(t) {
      return {
        ...sitting(10),
        blade: mix(-10, -3, t),
        drop: 0.012,
        palm: () => [0, -1, 0],
        axis: () => Z,
        hand: (s) => add(pressHandle(t), [0, 0, s * 0.345]),
        elbow: (s) => [-0.6, -0.55, s],
        gear: () => chestPressMachine(t),
      }
    },
  },
  'machine-fly': {
    kind: 'lift',
    rest: 1,
    yaw: 70,
    pitch: 18,
    ...chestFly,
    touch: machineTouch,
    pose(t) {
      const hands = 0.98
      const a = mix(fly.from, fly.to, t)
      return {
        ...sitting(6),
        blade: mix(-9, 2, t),
        drop: 0.012,
        palm: (s) => [cos(a), 0, -s * sin(a)],
        axis: () => Y,
        hand: (s) => flyHandle(s, t, hands),
        elbow: (s) => [-cos(a), -0.35, s * sin(a)],
        gear: () => flyMachine(t, hands),
      }
    },
  },
}
