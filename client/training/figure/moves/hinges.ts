import { band, barbell, bench, box, disc, dumbbell, kettlebell, rod } from '../gear.ts'
import { ankleUp, hang, hipsOver, plant, wristUp } from '../stance.ts'
import { size } from '../skeleton.ts'
import { type Foot, type Gear, type Move, type Side, sides } from '../types.ts'
import { type V, X, Z, add, cos, front, lean, mix, mul, norm, reach, sin, smooth, spin, sub, sum, table } from '../vec.ts'

const feetFlat = { 'ball L': 'floor', 'ball R': 'floor', 'heel L': 'floor', 'heel R': 'floor' } as const

/** Where the hips of someone standing are: the shin leaning ahead by so many degrees, the knee bent by so many. */
const standing = (shin: number, knee: number): V => hipsOver([0, ankleUp, 0], shin, knee)

/** Where the hips are over the ankles so far ahead, the knee bent by so many degrees, the feet so much wider than the hips. */
const hipsAt = (x: number, knee: number, wider = 0): V => {
  const leg = 2 * size.thigh * cos(knee / 2)
  return [x, ankleUp + Math.sqrt(leg ** 2 - x ** 2 - wider ** 2), 0]
}
/**
 * A Romanian deadlift: the hips go back over knees that keep their slight bend. `front`: how far ahead of the ankles a bar
 * is that hangs from the shoulders and slides down along the legs.
 */
function romanian(t: number, depth = 70) {
  const p = mix(3, depth, t)
  const pel = hipsAt(mix(-0.012, -0.195, t), mix(13, 19, t))
  const { middle: knee } = reach([0, ankleUp, 0], pel, X, size.shin, size.thigh)
  const barHeight = pel[1] + 0.488 * cos(p) - 0.614
  // over the shins, the kneecaps and the thighs, which grow thicker on the way up
  const above = barHeight - knee[1]
  const legX = above > 0 ? mix(knee[0], pel[0], above / (pel[1] - knee[1])) : mix(knee[0], 0, -above / (knee[1] - ankleUp))
  return { pel, p, front: legX + table([0.066, 0.072, 0.092, 0.102, 0.101], (above + 0.2) / 0.52) }
}

/**
 * Hips lifted off the floor from lying on the back, the hips' end of the spine `rise` degrees up. The shoulder blades stay
 * where they are and carry it: the ribs tip up far less, so neck and head can stay down.
 */
const bridge = (rise: number) => {
  const p = -90 - rise
  const [bend, from] = [rise * 0.75, 0.2]
  let up: V = [0, 0, 0]
  for (let y = 0.005; y < 0.49; y += 0.01) up = add(up, mul(lean(p + bend * smooth((y - from) / 0.3)), 0.01))
  return { pel: sub([-0.49, mix(0.118, 0.125, smooth((rise - 3) / 20)), 0], up), p, bend, from }
}
const bridgeTop = 26

/**
 * A trap bar, its middle at c on the level of its sleeves: a hexagon to stand in with a sleeve at its left and right
 * corner, and handles across it at the figure's sides, raised over the frame.
 */
const trapBar = { handleSide: 0.318, handleUp: 0.075 }
function trapBarGear(c: V): Gear[] {
  const at = (x: number, y: number, z: number) => add(c, [x, y, z])
  const [ahead, half, corner] = [0.31, 0.2, 0.49]
  const parts: Gear[] = [rod('trap bar', at(ahead, 0, -half), at(ahead, 0, half), 0.016), rod('trap bar', at(-ahead, 0, -half), at(-ahead, 0, half), 0.016)]
  const reach = (ahead * (corner - trapBar.handleSide)) / (corner - half) // where the slanting tubes are beside the handles
  for (const s of sides) {
    const z = s * trapBar.handleSide
    for (const x of [-1, 1]) {
      parts.push(rod('trap bar', at(x * ahead, 0, s * half), at(0, 0, s * corner), 0.016))
      parts.push(rod('trap bar', at(x * reach, 0, z), at(x * 0.1, trapBar.handleUp, z), 0.0125))
    }
    parts.push(
      rod('trap bar', at(-0.1, trapBar.handleUp, z), at(0.1, trapBar.handleUp, z), 0.0145),
      rod('trap bar', at(0, 0, s * (corner - 0.01)), at(0, 0, s * 0.78), 0.0245, 'metal', { kg: 35 }),
      disc('trap bar', at(0, 0, s * 0.535), Z, 0.036, 0.009, 'metal'),
      disc('trap bar', at(0, 0, s * 0.566), Z, 0.225, 0.021, 'plate', { dished: true }),
      disc('trap bar', at(0, 0, s * 0.6), Z, 0.036, 0.012, 'metal'),
    )
  }
  return parts
}

/** The 45 degree bench for back extensions, for legs that lean ahead by 45 degrees from the ankles at a. */
function backExtensionBench(a: V): Gear[] {
  const [up, out] = [lean(45), front(45)] // along the legs, and out of their front
  const at = (y: number, x: number, z = 0) => sum(a, mul(up, y), mul(out, x), [0, 0, z])
  const part = 'machine'
  const parts: Gear[] = []
  for (const s of sides)
    parts.push(
      // the pads for the thighs, a gap between them, the plate for the feet and the roller behind the ankles
      box(part, at(0.685, 0.128, s * 0.095), [0.03, 0.1, 0.08], 'pad', [out, up, Z], { r: 0.014 }),
      rod(part, at(0.775, 0.137, s * 0.015), at(0.775, 0.137, s * 0.175), 0.033, 'pad', { soft: true }),
      box(part, at(-0.085, 0.05, s * 0.1), [0.15, 0.012, 0.085], 'metal', [out, up, Z]),
      rod(part, at(0.1, -0.085, s * 0.035), at(0.1, -0.085, s * 0.19), 0.042, 'pad', { soft: true }),
    )
  const [thighs, feet] = [at(0.7, 0.17), at(-0.11, 0.03)]
  parts.push(
    box(part, at(0.7, 0.157), [0.008, 0.08, 0.16], 'metal', [out, up, Z]),
    rod(part, at(0.1, -0.085, -0.2), at(0.1, -0.085, 0.2), 0.011),
    rod(part, at(0.1, -0.085, 0), at(-0.1, -0.06, 0), 0.016),
    rod(part, feet, thighs, 0.024),
    rod(part, [thighs[0], thighs[1], 0], [thighs[0] + 0.08, 0.04, 0], 0.024),
    rod(part, feet, [feet[0] - 0.02, 0.04, 0], 0.024),
    box(part, [(feet[0] + thighs[0]) / 2 + 0.04, 0.022, 0], [(thighs[0] - feet[0]) / 2 + 0.12, 0.022, 0.028]),
    box(part, [feet[0] - 0.06, 0.018, 0], [0.03, 0.018, 0.26]),
    box(part, [thighs[0] + 0.12, 0.018, 0], [0.03, 0.018, 0.26]),
  )
  return parts
}

/** On in line with the forearm, but square to a bar along z: how a hand points that lies over a bar without bending back. */
function straightWrist(shoulder: V, bar: V, elbow: V): V {
  const { middle, end } = reach(shoulder, bar, elbow, size.arm, size.fore + size.palm)
  const [x, y] = sub(end, middle)
  return norm([x, y, 0])
}

/** Where the hips are with the trunk leaning by p and the shoulders at this place ahead and up. */
const underShoulders = (p: number, x: number, y: number): V => [x - 0.488 * sin(p) + 0.012 * cos(p), y - 0.488 * cos(p) - 0.012 * sin(p), 0]

export const hinges: Record<string, Move> = {
  deadlift: {
    kind: 'lift',
    yaw: -35,
    main: ['hams', 'glutes'],
    help: ['lats', 'Erector spinae', 'traps'],
    touch: feetFlat,
    pose(t) {
      // the knees straighten first, so the bar comes past them; then the hips
      const p = table([58.5, 57.5, 49, 26, 1], t)
      const x = table([0.09, 0.09, 0.092, 0.098, 0.1035], t)
      return {
        pel: standing(table([12.9, 5, 1.5, 2, 2.5], t), table([88.3, 58, 32, 15, 5], t)),
        p,
        bend: table([4, 3, 1, 0, 0], t),
        head: p * 0.88,
        blade: -4,
        palm: () => [-1, 0, 0],
        axis: () => Z,
        hand: (s, k) => hang(k, s, x, s * 0.265, 0.6205),
        elbow: (s) => [-0.75, 0, s * 0.6],
        foot: (s) => plant(s, [0, 0, s * 0.105], { out: 8 }),
        knee: (s) => [1, 0.1, s * 0.08],
        gear: (k) => barbell([x, k.hands[1][1], 0], { plate: 0.225 }),
      }
    },
  },
  'romanian-deadlift': {
    kind: 'rep',
    yaw: -32,
    main: ['hams'],
    help: ['glutes'],
    touch: feetFlat,
    pose(t) {
      const { pel, p, front: x } = romanian(t)
      return {
        pel,
        p,
        head: p * 0.8,
        blade: -5,
        palm: () => [-1, 0, 0],
        axis: () => Z,
        hand: (s, k) => hang(k, s, x, s * 0.265, 0.6205),
        elbow: (s) => [-0.75, 0, s * 0.6],
        foot: (s) => plant(s, [0, 0, s * 0.105], { out: 7 }),
        knee: () => [1, 0.1, 0],
        gear: (k) => barbell([x, k.hands[1][1], 0]),
      }
    },
  },
  'hip-thrust': {
    kind: 'lift',
    rest: 1,
    yaw: -20,
    pitch: 3,
    main: ['glutes'],
    help: ['hams'],
    touch: { ...feetFlat, 'upper back': 'bench', hips: 'barbell' },
    pose(t) {
      // the back turns about the bench's rounded edge, just below the shoulder blades
      const p = mix(-48, -90, t)
      const edge: V = [-0.012, 0.388, 0]
      const pel = sum(edge, mul(front(p), 0.012 + mix(0.095, 0.107, t)), mul(lean(p), -0.38))
      const bar = sum(pel, mul(front(p), table([0.215, 0.159, 0.141, 0.138, 0.14], t)), mul(lean(p), table([0.085, 0.04, 0.01], t)))
      return {
        pel,
        p,
        head: mix(-30, -52, t),
        palm: () => mul(front(p), -1),
        axis: () => Z,
        hand: (s) => add(bar, [0, 0, s * 0.265]),
        point: (s, k) => straightWrist(k.sh(s), add(bar, [0, 0, s * 0.265]), [-0.5, -0.4, s * 0.7]),
        elbow: (s) => [-0.5, -0.4, s * 0.7],
        foot: (s) => plant(s, [0.81, 0, s * 0.15], { out: 10 }),
        knee: (s) => [0.2, 1, s * 0.15],
        gear: () => [
          ...bench([-0.14, 0, 0], { top: 0.4, across: true }),
          ...barbell(bar, { plate: 0.125, kg: 50 }),
          rod('barbell', add(bar, [0, 0, -0.18]), add(bar, [0, 0, 0.18]), 0.044, 'pad', { soft: true }),
        ],
      }
    },
  },
  'glute-bridge': {
    kind: 'lift',
    rest: 1,
    yaw: 14,
    main: ['glutes'],
    help: ['hams'],
    touch: { ...feetFlat, 'upper back': 'floor', head: 'floor', 'hand L': 'floor', 'hand R': 'floor' },
    pose(t) {
      return {
        ...bridge(mix(3, bridgeTop, t)),
        head: -91,
        nod: 0,
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: () => X,
        hand: (s) => [0.045, wristUp, s * 0.27],
        elbow: (s) => [0, -0.35, s],
        foot: (s) => plant(s, [0.335, 0, s * 0.13], { out: 6 }),
        knee: (s) => [0.3, 1, s * 0.05],
        gear: () => [],
      }
    },
  },
  'sumo-deadlift': {
    kind: 'lift',
    yaw: -42,
    main: ['glutes'],
    help: ['quads', 'hams', 'lats', 'Erector spinae', 'traps'],
    touch: feetFlat,
    pose(t) {
      const p = table([50, 49, 42, 23, 1], t)
      const x = 0.105 // straight up
      return {
        pel: underShoulders(p, table([0.11, 0.115, 0.11, 0.065, 0.02], t), mix(0.85, 1.361, t)),
        p,
        head: p * 0.72,
        blade: -4,
        palm: () => [-1, 0, 0],
        axis: () => Z,
        hand: (s, k) => hang(k, s, x, s * 0.16, 0.6205),
        elbow: (s) => [-0.75, 0, s * 0.6],
        foot: (s) => plant(s, [0, 0, s * 0.4], { out: 42 }),
        knee: (s) => [0.62, 0.1, s * 0.8],
        gear: (k) => barbell([x, k.hands[1][1], 0], { plate: 0.225 }),
      }
    },
  },
  'trap-bar-deadlift': {
    kind: 'lift',
    yaw: 32,
    pitch: 16,
    main: ['quads', 'glutes'],
    help: ['hams', 'lats', 'Erector spinae', 'traps'],
    touch: feetFlat,
    pose(t) {
      const p = table([48, 44, 35, 19, 1], t)
      const x = 0.055
      return {
        pel: underShoulders(p, table([0.085, 0.08, 0.065, 0.035, 0.018], t), mix(0.909, 1.418, t)),
        p,
        head: p * 0.72,
        blade: -3,
        palm: (s) => [0, 0, -s],
        axis: () => X,
        hand: (s, k) => hang(k, s, x, s * trapBar.handleSide, 0.6205),
        elbow: (s) => [-1, 0, s * 0.3],
        foot: (s) => plant(s, [0, 0, s * 0.12], { out: 8 }),
        knee: (s) => [1, 0.1, s * 0.12],
        gear: (k) => trapBarGear([x, k.hands[1][1] - trapBar.handleUp, 0]),
      }
    },
  },
  'dumbbell-romanian-deadlift': {
    kind: 'rep',
    yaw: -32,
    main: ['hams'],
    help: ['glutes'],
    touch: feetFlat,
    pose(t) {
      const { pel, p, front: bar } = romanian(t)
      const x = bar + 0.045 // the dumbbells' heads are thicker than a bar
      return {
        pel,
        p,
        head: p * 0.8,
        blade: -4,
        palm: () => [-1, 0, 0],
        axis: () => Z,
        hand: (s, k) => hang(k, s, x, s * 0.17, 0.6205),
        elbow: (s) => [-0.75, 0, s * 0.6],
        foot: (s) => plant(s, [0, 0, s * 0.105], { out: 7 }),
        knee: () => [1, 0.1, 0],
        gear: (k) => ([0, 1] as const).flatMap((i) => dumbbell(k.hands[i], Z)),
      }
    },
  },
  'single-leg-romanian-deadlift': {
    kind: 'rep',
    yaw: -28,
    one: 1,
    main: ['hams'],
    help: ['glutes'],
    touch: { 'ball R': 'floor', 'heel R': 'floor' },
    pose(t) {
      const p = mix(3, 74, t)
      const pel: V = [mix(-0.01, -0.13, t), mix(0.925, 0.893, t), 0]
      const x = table([0.147, 0.147, 0.148, 0.158, 0.17], t)
      // the free leg goes back as the trunk goes ahead, one line from head to heel
      const thigh = mix(-6, 74, t)
      const shin = thigh + table([51, 39, 21, 9, 5], t)
      const free = sum(pel, [0, 0, -0.088], mul(lean(thigh), -0.43), mul(lean(shin), -0.43))
      return {
        pel,
        p,
        head: p * 0.85,
        blade: -4,
        palm: () => [-1, 0, 0],
        axis: () => Z,
        hand: (s, k) => hang(k, s, x, s * 0.17, 0.6205),
        elbow: (s) => [-0.75, 0, s * 0.6],
        foot: (s) => (s > 0 ? plant(s, [0, 0, 0.005], { out: 4 }) : { ankle: free, point: mix(5, 15, t) }),
        knee: (s) => (s > 0 ? [1, 0.1, 0] : front(thigh)),
        gear: (k) => ([0, 1] as const).flatMap((i) => dumbbell(k.hands[i], Z)),
      }
    },
  },
  'band-romanian-deadlift': {
    kind: 'rep',
    yaw: -32,
    main: ['hams'],
    help: ['glutes'],
    touch: feetFlat,
    pose(t) {
      const { pel, p, front: x } = romanian(t)
      return {
        pel,
        p,
        head: p * 0.8,
        blade: -4,
        palm: () => [-1, 0, 0],
        axis: () => Z,
        hand: (s, k) => hang(k, s, x, s * 0.2, 0.6205),
        elbow: (s) => [-0.75, 0, s * 0.6],
        foot: (s) => plant(s, [0, 0, s * 0.105], { out: 7 }),
        knee: () => [1, 0.1, 0],
        gear: (k) => {
          // from fist to fist under the middle of both feet
          const side = (s: Side): V[] => {
            const c = k.hands[s < 0 ? 0 : 1]
            return [[c[0], c[1], c[2] - s * 0.05], c, [c[0], c[1], c[2] + s * 0.046], [0.055, 0.012, s * 0.165], [0.055, 0.0015, s * 0.145]]
          }
          return [band([...side(-1), ...side(1).reverse()], 0.75, { across: X })]
        },
      }
    },
  },
  'good-morning': {
    kind: 'rep',
    yaw: -36,
    main: ['hams'],
    help: ['glutes', 'lats', 'Erector spinae', 'traps'],
    touch: { ...feetFlat, 'upper back': 'barbell' },
    pose(t) {
      const p = mix(4, 60, t)
      const x = mix(-0.03, 0.085, t) // the bar, over the feet
      return {
        pel: hipsAt(x + 0.1325 * cos(p) - 0.497 * sin(p), mix(13, 20, t), 0.042),
        p,
        head: p * 0.75,
        blade: -4,
        palm: () => mul(front(p), 1),
        axis: () => Z,
        hand: (s, k) => k.B(-0.1325, 0.497, s * 0.37),
        elbow: (s) => add(mul(lean(p), -1), add(mul(front(p), -0.55), [0, 0, s * 0.1])),
        foot: (s) => plant(s, [0, 0, s * 0.13], { out: 10 }),
        knee: (s) => [1, 0.1, s * 0.1],
        gear: (k) => barbell(k.B(-0.1325, 0.497, 0), { plate: 0.14, kg: 40 }),
      }
    },
  },
  'kettlebell-swing': {
    kind: 'loop',
    seconds: 2,
    keys: 32,
    yaw: -24,
    main: ['glutes', 'hams'],
    help: ['abs', 'obliques'],
    touch: feetFlat,
    pose(t) {
      // 0: the bell far back between the thighs; 1: at chest height. The hips snap first, the bell floats on after them.
      const up = (1 - cos(360 * t)) / 2
      const hips = smooth(up / 0.62)
      const p = mix(73, -2, hips)
      const arms = mix(-49, 84, smooth(up))
      const x = mix(-0.24, 0.012, hips)
      return {
        pel: hipsAt(x, mix(45, 4, hips), 0.162), // the knees straight at the top
        p,
        head: mix(50, 0, hips),
        blade: 3,
        palm: () => [-cos(arms), -sin(arms), 0],
        axis: () => Z,
        rad: 0.0175, // a loose grip: the arms only guide it
        hand: (s, k) => {
          const shoulder = k.sh(s)
          return [shoulder[0] + 0.605 * sin(arms), shoulder[1] - 0.605 * cos(arms), s * 0.038]
        },
        point: (s) => [sin(arms), -cos(arms), -s * 0.08],
        elbow: (s) => [-cos(arms), -sin(arms), s * 0.3],
        foot: (s) => plant(s, [0, 0, s * 0.25], { out: 18 }),
        knee: (s) => [1, 0.1, s * 0.5],
        gear: (k) => kettlebell(mul(add(k.hands[0], k.hands[1]), 0.5), spin(norm(add(k.hold[1].point, k.hold[-1].point)), Z, -8), Z),
      }
    },
  },
  'single-leg-glute-bridge': {
    kind: 'lift',
    rest: 1,
    yaw: 14,
    one: 1,
    main: ['glutes'],
    help: ['hams'],
    touch: { 'ball R': 'floor', 'heel R': 'floor', 'upper back': 'floor', head: 'floor', 'hand L': 'floor', 'hand R': 'floor' },
    pose(t) {
      const lifted = bridge(mix(3, bridgeTop, t))
      const { pel } = lifted
      // the free leg stays beside the working thigh, nearly straight
      const thigh: V = [cos(mix(48, 28, t)), sin(mix(48, 28, t)), 0]
      const shin: V = [cos(mix(42, 24, t)), sin(mix(42, 24, t)), 0]
      return {
        ...lifted,
        head: -91,
        nod: 0,
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: () => X,
        hand: (s) => [0.045, wristUp, s * 0.27],
        elbow: (s) => [0, -0.35, s],
        foot: (s): Foot => (s > 0 ? plant(s, [0.335, 0, 0.09], { out: 4 }) : { ankle: sum(pel, [0, 0, -0.088], mul(thigh, 0.43), mul(shin, 0.43)), point: 8 }),
        knee: () => [0.3, 1, 0],
        gear: () => [],
      }
    },
  },
  'back-extension': {
    kind: 'rep',
    yaw: -28,
    main: ['glutes', 'hams'],
    help: ['lats', 'Erector spinae', 'traps'],
    held: 'the roller behind the ankles',
    touch: { 'ball L': 'machine', 'ball R': 'machine', 'heel L': 'machine', 'heel R': 'machine', 'thigh L': 'machine', 'thigh R': 'machine' },
    pose(t) {
      const p = mix(45, 117, t)
      const ankle: V = [0, 0.3, 0]
      const legs = lean(45)
      return {
        pel: add(ankle, mul(legs, 0.857)),
        p,
        head: p - 4,
        grip: 'flat',
        // the arms crossed on the chest
        palm: (s, k) => k.R(mul(front(p), -1)),
        point: (s) => norm(add(mul(lean(p), 0.45), [0, 0, -s])),
        hand: (s, k) => k.B(s > 0 ? 0.15 : 0.12, 0.36, -s * 0.0),
        elbow: (s) => add(mul(lean(p), -1), [0, 0, s * 0.6]),
        foot: (s) => plant(s, add([0, 0.3, s * 0.1], mul(legs, -ankleUp)), { ahead: front(45), up: legs, out: 4 }),
        knee: () => front(45),
        gear: () => backExtensionBench(ankle),
      }
    },
  },
  superman: {
    kind: 'lift',
    rest: 1.2,
    yaw: -22,
    pitch: 22,
    main: ['glutes'],
    help: ['lats', 'Erector spinae', 'traps'],
    touch: {
      hips: 'floor',
      belly: 'floor',
      'hand L': [['floor', 0, 0]],
      'hand R': [['floor', 0, 0]],
      'knee L': [['floor', 0, 0]],
      'knee R': [['floor', 0, 0]],
      'toes L': [['floor', 0, 0]],
      'toes R': [['floor', 0, 0]],
    },
    pose(t) {
      const [thigh, shin] = [mix(95.3, 81, t), mix(93.3, 79, t)]
      return {
        pel: [0, 0.108, 0],
        p: 87.5,
        bend: mix(0, -20, t),
        from: 0.14,
        head: mix(88, 74, t),
        nod: 0.01,
        grip: 'flat',
        palm: () => [0, -1, 0],
        point: () => X,
        hand: (s, k) => [k.sh(s)[0] + 0.53, mix(wristUp, k.sh(s)[1] + 0.05, t), s * 0.2],
        elbow: (s) => [0, 0.2, s],
        leg: (s) => [
          [-sin(thigh), cos(thigh), s * 0.07],
          [-sin(shin), cos(shin), s * 0.07],
        ],
        flex: 62,
        knee: () => [0, -1, 0],
        gear: () => [],
      }
    },
  },
}
