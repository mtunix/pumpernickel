import { box, wall } from '../gear.ts'
import { shoeOf } from '../skeleton.ts'
import { wristUp } from '../stance.ts'
import { type Foot, type Move, type Pose, type Side, sides } from '../types.ts'
import { type V, Y, add, at, cos, front, glide, lean, len, mix, mul, sin, smooth, sub, sum } from '../vec.ts'

const down = mul(Y, -1)
const deltoids = ['Deltoid, front', 'Deltoid, side']
const onHands: Move['touch'] = { 'hand L': 'floor', 'hand R': 'floor' }

/** Straight arms, legs with the knees as good as straight, and the trunk from the hip joints to the shoulders. */
const [armLong, legLong, trunkLong] = [0.546, 0.857, 0.488]

/** A foot: its ankle, how far the toes point down from straight ahead (90: straight down), and how far they are bent up. */
type Placed = { ankle: V; tip: number; curl: number }
const shoe = (tip: number, curl = 0) => shoeOf([cos(tip), -sin(tip), 0], [-sin(tip), -cos(tip), 0], curl)
const footOf = ({ ankle, tip, curl }: Placed, z: number): Foot => ({ ankle: add(ankle, [0, 0, z]), ...shoe(tip, curl) })
/** On the ball on the floor, which is at x, the toes flat. */
const onBall = (x: number, tip: number): Placed => ({ ankle: sub([x, 0.013, 0], shoe(tip).ball), tip, curl: tip })

// ---------- the front to a wall, whose face is at x = 0: up it on hands and feet ----------

/** On the wall, the ankle so high: on the ball with the toes flat, or `pointed`, only the toes' ends on it. */
function onWall(high: number, tip: number, pointed = false): Placed {
  const curl = pointed ? 0 : tip - 90
  const { ball, toe } = shoe(tip, curl)
  return { ankle: [pointed ? 0.009 - toe[0] : 0.013 - ball[0], high, 0], tip, curl }
}

/** A step: a hand nearer to the wall (`hand`: how far from it), or a foot higher, while the shoulders go to `over`. */
type Step = { s: Side; hand?: number; foot?: Placed; over?: number }
const byWall = onBall(0.13, 62)
const [far, near] = [1.37, 0.19]

/**
 * The walk, one step after the other: both feet on the wall; then a hand and the other side's foot in turn, while the
 * shoulders go on over that hand; at last the other hand beside it, and the feet up until the body is long.
 */
function walkUp(): Step[] {
  const steps: Step[] = [
    { s: -1, foot: onWall(0.7, 112) },
    { s: 1, foot: onWall(0.9, 118), over: far },
  ]
  const strides = 9
  for (let i = 1; i <= strides; i++) {
    const s: Side = i % 2 ? 1 : -1
    const x = mix(near, far, (1 - i / strides) ** 1.25) // shorter ones towards the end
    // the foot goes nearly as high as the body reaches, longer the more upright it is
    const upright = smooth((far - x) / (far - near))
    const long = trunkLong + legLong + 0.062 * sin(85 * upright) + 0.03 * (i / strides) - 0.038
    const high = wristUp + armLong + Math.sqrt(long ** 2 - (x - 0.12) ** 2)
    const legs = (Math.atan2(x - 0.11, high - 0.57) * 180) / Math.PI // their lean, from upright
    const foot = i > 5 ? onWall(high, 219 - legs * 0.8, true) : onWall(high, 192 - legs)
    steps.push({ s, hand: x }, { s: -s as Side, foot, over: x })
  }
  const last = steps.at(-1)!
  const tall = onWall(last.foot!.ankle[1] + 0.037, last.foot!.tip, true)
  return [...steps, { s: last.s, hand: near }, { s: -last.s as Side, foot: tall, over: near }, { s: last.s, foot: tall, over: near }]
}
const walk = walkUp()

/** How much of the i-th step is done, u steps into the walk, and how far off the ground it is on its way (0…1). */
const done = (u: number, i: number) => smooth(u - i)
const aloft = (u: number, i: number) => sin(180 * done(u, i)) ** 1.5

function handAt(s: Side, u: number) {
  let [x, lift] = [far, 0]
  for (const [i, { s: side, hand }] of walk.entries())
    if (side === s && hand) {
      x = mix(x, hand, done(u, i))
      lift += aloft(u, i)
    }
  return { x, lift }
}
function footAt(s: Side, u: number): Placed {
  let { ankle, tip, curl } = byWall
  for (const [i, { s: side, foot }] of walk.entries())
    if (side === s && foot) {
      ankle = add(at(ankle, foot.ankle, done(u, i)), [0.07 * aloft(u, i), 0, 0])
      tip = mix(tip, foot.tip, done(u, i))
      curl = mix(curl, foot.curl, done(u, i)) * (1 - 0.6 * aloft(u, i))
    }
  return { ankle, tip, curl }
}

/** The body u steps into the walk, on straight arms, in one line from the shoulders to the foot that is higher up. */
function facingWall(u: number): Pose {
  const up = smooth(u / walk.length)
  let [x, z, dip, feet] = [far, 0, 0, byWall.ankle]
  for (const [i, { s, foot, hand, over }] of walk.entries()) {
    if (foot && over) {
      x = mix(x, over, smooth((u - i + 0.8) / 1.8))
      feet = at(feet, foot.ankle, smooth((u - i + 0.35) / 1.35))
    }
    if (hand) {
      // over to the hand that stays on the floor, which gives way a little
      const by = smooth((u - i + 0.6) / 0.8) * smooth((i + 1.6 - u) / 0.8)
      z -= s * mix(0.06, 0.085, u / walk.length) * by
      dip += 0.008 * by
    }
  }
  x += 0.01
  /** How far the shoulders are ahead of a hand. */
  const past = (s: Side) => x - handAt(s, u).x
  // As low as the hand on the floor asks that is farther from under the shoulders; a forearm never leans over the fingers.
  const lower = sides.map((s) => {
    const [off, aside] = [past(s), s * 0.03 - z]
    const long = armLong - 0.008 * smooth(-off / 0.08)
    const high = Math.min(Math.sqrt(long ** 2 - off ** 2 - aside ** 2), off < 0 ? 1 : 0.2475 + Math.sqrt(0.297 ** 2 - off ** 2))
    return (armLong - high) * (1 - handAt(s, u).lift)
  })
  const shoulders: V = [x, wristUp + armLong - Math.hypot(...lower) - dip, z]

  // What the line to the feet is shorter than the body, the hips give way to the back and the knees bend. The trunk grows
  // as the arms come overhead (skeleton.ts), and as the shoulders are pushed up to the ears.
  const line = sub(shoulders, add(feet, [0, 0, z]))
  const straight = (Math.atan2(line[0], line[1]) * 180) / Math.PI
  const shrug = 0.03 * up
  let [p, trunk] = [straight, trunkLong]
  for (let i = 0; i < 4; i++) {
    trunk = trunkLong + 0.062 * Math.max(0, -cos(p)) + shrug
    p = straight + 150 * Math.max(0, trunk + legLong - len(line))
  }
  return {
    pel: sum(shoulders, mul(lean(p), -trunk), mul(front(p), 0.012)),
    p,
    head: p - 8,
    blade: 3,
    drop: -shrug,
    grip: 'flat',
    palm: () => down,
    point: (s) => [1, -0.5 * handAt(s, u).lift, s * 0.1],
    hand: (s) => {
      const { x, lift } = handAt(s, u)
      return [x, wristUp + 0.09 * lift, s * 0.2]
    },
    elbow: (s) => [-1, 0.3, s * (mix(0.35, 0.65, up) + 0.3 * up * smooth(-past(s) / 0.1) - 0.45 * smooth(past(s) / 0.1))],
    foot: (s) => footOf(footAt(s, u), s * 0.09),
    knee: (s) => add(front(p), [0, 0, s * mix(0.25, 1.5, up)]),
    gear: () => wall(0, 1, { height: 2.35, width: 0.75, z: -0.2 }),
  }
}

/** Each hand on the floor and each foot on the floor, then the wall, but while it steps. */
function touchedOnWalk(): Move['touch'] {
  const touch: Record<string, [string, number, number][]> = {}
  for (const s of sides)
    for (const part of ['hand', 'foot'] as const) {
      const own = [...walk.keys()].filter((i) => walk[i].s === s && walk[i][part])
      touch[`${part === 'foot' ? 'toes' : 'hand'} ${s > 0 ? 'R' : 'L'}`] = [0, ...own.map((i) => i + 1)].map((from, n) => [
        part === 'foot' && n ? 'wall' : 'floor',
        from / walk.length,
        (own[n] ?? walk.length) / walk.length,
      ])
    }
  return touch
}

// ---------- the back to a wall, which is ahead of the hands ----------

// The figure faces away from the wall (-x), the fingers towards it. The head comes down ahead of the hands, a little
// nearer to the wall; the heels slide down it.
const wallAt = 0.3
const heelsAt = wallAt - 0.09
/** On straight arms (0), and down until the head touches (1). */
const lowered = (t: number) => ({ pel: [mix(0.05, 0.14, t), mix(1.103, 0.84, t), 0] as V, p: mix(183, 181, t), head: mix(180, 184, t) })
/** The ankles with the heels on the wall. */
const heelsOnWall = (pel: V): V => [heelsAt, pel[1] + Math.sqrt(legLong ** 2 - (heelsAt - pel[0]) ** 2), 0]
const byTheWall = {
  grip: 'flat',
  palm: () => down,
  point: (s: Side): V => [1, 0, s * 0.12],
  hand: (s: Side): V => [0, wristUp, s * 0.25],
  elbow: (s: Side): V => [-1, 0.2, s * 0.75],
  // The wall ends just past the near heel, so that it doesn't stand before the shoulders.
  gear: () => [
    ...wall(wallAt, -1, { height: 2.15, width: 0.68, z: -0.21 }),
    box('cushion', [0.1, 0.02, 0], [0.11, 0.02, 0.13], 'pad', undefined, { r: 0.012 }),
  ],
} satisfies Partial<Pose>

/** 0…1 while t goes from `from` to `to`, softly. */
const during = (t: number, from: number, to: number) => smooth((t - from) / (to - from))
/** A direction and a length from the hips, as an angle from upright over the front of a body on its head. */
const round = (v: V) => ({ angle: (Math.atan2(-v[0], v[1]) * 180) / Math.PI, long: len(v) })

/**
 * The negative at t: in 5 s down until the head touches; then a foot after the other to the floor, the knees bent, the
 * head and the hands staying where they are; up on straight arms, the feet carrying; and a kick up into the handstand.
 */
function negative(t: number): Pose {
  const top = lowered(0)
  const low = lowered(glide(t, 0, 0.5))
  const tipped = during(t, 0.55, 0.69)
  const push = during(t, 0.69, 0.785)
  const kick = during(t, 0.785, 0.965)

  // the trunk tips over the head, whose crown stays on the cushion
  const crown = sum(low.pel, mul(lean(low.p), 0.585), mul(lean(low.head), 0.112))
  const tippedTo = { p: mix(low.p, 142, tipped), head: mix(low.head, 172, tipped) }
  const overHead = sum(crown, mul(lean(tippedTo.head), -0.112), mul(lean(tippedTo.p), trunkLong - 0.585))
  // from there the shoulders go up over the hands, and with the kick the hips over the shoulders
  const p = mix(mix(tippedTo.p, 132, push), top.p, kick)
  const shoulders = at(at(overHead, [-0.07, 0.592, 0], push), add(top.pel, mul(lean(top.p), trunkLong)), kick)
  const pel = add(shoulders, mul(lean(p), -trunkLong))

  const leg = (s: Side) => {
    // the right foot comes down first and goes up first, the left one pushes off
    const [off, up] = s > 0 ? [during(t, 0.53, 0.655), during(t, 0.77, 0.92)] : [during(t, 0.555, 0.68), during(t, 0.825, 0.98)]
    const on = off * (1 - up) // the floor (1) or the wall (0)
    const standing = onBall(-0.69, mix(48, 72, during(t, 0.77, 0.85)))
    // round the hips from one to the other, the knee bent on the way
    const [a, b] = [round(sub(heelsOnWall(pel), pel)), round(sub(standing.ankle, pel))]
    const angle = mix(a.angle, b.angle, on)
    const bent = up ? (s > 0 ? 0.06 : 0.18) : 0.36
    const long = Math.min(legLong, mix(a.long, b.long, on) * (1 - bent * sin(180 * on)))
    const placed = { ankle: add(pel, mul(lean(-angle), long)), tip: mix(380 - p, standing.tip, on), curl: standing.curl * on ** 4 }
    return { placed, knee: sub([0, 0, s * 0.1], front(-angle)) }
  }
  return {
    ...byTheWall,
    pel,
    p,
    head: mix(mix(tippedTo.head, 156, push), top.head, kick),
    foot: (s) => footOf(leg(s).placed, s * 0.07),
    knee: (s) => leg(s).knee,
  }
}

export const handstands: Record<string, Move> = {
  'wall-walk': {
    kind: 'path',
    seconds: 27,
    keys: 150,
    yaw: 20,
    pitch: 10,
    main: [...deltoids, 'abs', 'obliques'],
    help: ['triceps'],
    touch: touchedOnWalk(),
    pose: (t) => facingWall(t * walk.length),
  },
  'chest-to-wall-handstand': {
    kind: 'hold',
    yaw: 12,
    pitch: 8,
    main: [...deltoids, 'abs', 'obliques'],
    help: ['triceps'],
    touch: { ...onHands, 'toes L': 'wall', 'toes R': 'wall' },
    pose: (t) => ({ ...facingWall(walk.length), breath: t }),
  },
  'negative-handstand-push-up': {
    kind: 'loop',
    seconds: 10.5,
    keys: 96,
    yaw: -24,
    pitch: 8,
    main: deltoids,
    help: ['triceps'],
    touch: {
      ...onHands,
      'heel R': [
        ['wall', 0, 0.53],
        ['wall', 0.92, 1],
      ],
      'heel L': [
        ['wall', 0, 0.555],
        ['wall', 0.98, 1],
      ],
      head: [['cushion', 0.5, 0.69]],
      'toes R': [['floor', 0.655, 0.77]],
      'toes L': [['floor', 0.68, 0.825]],
    },
    // the first foot about to land, and the kick once the last one has pushed off
    steps: [
      [0.6, 0.655],
      [0.825, 0.93],
    ],
    pose: negative,
  },
  'handstand-push-up': {
    kind: 'rep',
    yaw: 14,
    pitch: 8,
    main: deltoids,
    help: ['triceps'],
    touch: { ...onHands, 'heel L': 'wall', 'heel R': 'wall', head: [['cushion', 1, 1]] },
    pose(t) {
      const body = lowered(t)
      return {
        ...byTheWall,
        ...body,
        foot: (s) => ({ ankle: add(heelsOnWall(body.pel), [0, 0, s * 0.07]), point: 20 }),
        knee: () => [-1, 0, 0],
      }
    },
  },
}
