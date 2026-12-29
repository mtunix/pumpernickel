// The figure's skeleton: a frame per bone, from a pose (types.ts). Limb frames: X their front, Y from the near joint to
// the far one, Z outwards.
import { type Axes, type Bone, type BoneName, type Foot, type PerSide, type Pose, type Side, type Skeleton, sides } from './types.ts'
import { D, type V, X, Y, add, at, clamp, cos, cross, dot, front, lean, len, mix, mul, norm, reach, reject, sin, smooth, spin, sub, sum } from './vec.ts'

export const size = { thigh: 0.43, shin: 0.43, arm: 0.3, fore: 0.25, palm: 0.075, hip: 0.088, shoulder: 0.172 }

const value = <T>(v: PerSide<T>, s: Side): T => (typeof v === 'function' ? (v as (s: Side) => T)(s) : v)

/** The turn that takes the direction a to b, applied to v. */
function carry(v: V, a: V, b: V): V {
  const c = add(a, b)
  return sub(add(v, mul(b, 2 * dot(v, a))), mul(c, dot(v, c) / (1 + dot(a, b))))
}

/** Where the middle finger's tip is in the hand's own frame, for finger joints bent so far. */
export function fingertip([a, b, c]: [number, number, number]): V {
  let [x, y] = [0.004, 0.08]
  let angle = a
  for (const [length, next] of [
    [0.031, b],
    [0.026, c],
    [0.02, 0],
  ] as const) {
    x += length * sin(angle)
    y += length * cos(angle)
    angle += next
  }
  // the pad, not the bone
  const end = a + b + c
  return [x + 0.0075 * cos(end), y - 0.0075 * sin(end), 0.0098]
}

export function solve(pose: Pose): Skeleton {
  const o = pose
  const [turn, roll] = [o.turn ?? 0, o.roll ?? 0]
  const heading = (v: V): V => [v[0] * cos(turn) - v[2] * sin(turn), v[1], v[0] * sin(turn) + v[2] * cos(turn)]
  const R = (v: V): V => heading([v[0], v[1] * cos(roll) - v[2] * sin(roll), v[1] * sin(roll) + v[2] * cos(roll)])
  /** Up, ahead and right of something leaning by `a`, tipped to its right by `b` and turned to its right by `w`. */
  const axes = (a: number, b: number, w: number) => {
    const [u0, f0, r0] = [lean(a), front(a), [0, 0, 1] as V]
    const u = add(mul(u0, cos(b)), mul(r0, sin(b)))
    const r = sub(mul(r0, cos(b)), mul(u0, sin(b)))
    return { u: R(u), f: R(add(mul(f0, cos(w)), mul(r, sin(w)))), r: R(sub(mul(r, cos(w)), mul(f0, sin(w)))) }
  }

  const [bend, side, twist] = [o.bend ?? 0, o.side ?? 0, o.twist ?? 0]
  const bent = (y: number, from: number, over: number) => smooth((y - from) / over)
  const samples: Skeleton['samples'] = []
  let c = add(o.pel, mul(axes(o.p, 0, 0).u, -0.12))
  for (let y = -0.12; y < 0.66; y += 0.02) {
    const frame = axes(o.p + bend * bent(y, o.from ?? 0.04, 0.3), side * bent(y, 0.03, 0.36), twist * bent(y, 0.02, 0.4))
    samples.push({ y, c, ...frame })
    c = add(c, mul(frame.u, 0.02))
  }
  const spine = (y: number) => {
    const q = samples[clamp(Math.round((y + 0.12) / 0.02), 0, samples.length - 1)]
    return { ...q, c: add(q.c, mul(q.u, y - q.y)) }
  }
  const B = (x: number, y: number, z: number): V => {
    const q = spine(y)
    const out = x > 0 && o.breath ? x * (1 + 0.09 * o.breath * Math.exp(-(((y - 0.27) / 0.17) ** 2))) : x
    return sum(q.c, mul(q.f, out), mul(q.r, z))
  }

  const F = {} as Record<BoneName, Bone>
  const k = { o, B, spine, samples, R, F, hands: [], hold: {}, shoe: {}, missed: { hand: 0, foot: 0 }, gear: [] } as unknown as Skeleton
  const chest = spine(0.5)
  const base = (s: Side) => B(-0.012, 0.488, s * size.shoulder)
  k.sh = (s) => F[`S${s}`].o
  for (const s of sides) F[`S${s}`] = { o: base(s), X: chest.f, Y: chest.u, Z: mul(chest.r, s) }

  k.neck = B(-0.012, 0.585, 0)
  const skull = axes(o.head, o.tilt ?? side, o.look ?? twist)
  F.D = { o: sum(k.neck, mul(skull.u, 0.112), mul(skull.f, o.nod ?? 0.022)), X: skull.f, Y: skull.u, Z: skull.r }

  for (const s of sides) arm(k, s, chest, base(s))
  for (const s of sides) leg(k, s, turn)
  k.gear = o.gear(k)
  return k
}

/** How far behind the chest an arm goes by itself, in degrees; hanging from it, the body stretches it further. */
export const armBehind = 62

/**
 * Where the front of an upper arm along `arm` is, turned no more than it must be from hanging: carried by way of a
 * direction in the middle of its reach, so nowhere an arm goes does it flip. On that way it turns the more the farther
 * behind the arm is, though the arm itself doesn't: so an arm stretched farther back than it goes by itself is carried
 * straight on, from where it passed that point as it swung back from hanging.
 */
function armFront(chest: { u: V; f: V; r: V }, s: Side, arm: V): V {
  const middle = norm(sum(mul(chest.u, -0.35), mul(chest.r, s * 0.8), mul(chest.f, 0.5)))
  const to = (way: V) => carry(carry(chest.f, mul(chest.u, -1), middle), middle, way)
  const behind = -dot(arm, chest.f)
  if (behind <= sin(armBehind)) return norm(reject(to(arm), arm))
  const swing = reject(arm, chest.u)
  const passed = (sin(armBehind) * len(swing)) / behind // (the sine of how far it had swung there)
  const edge = add(mul(norm(swing), passed), mul(chest.u, -Math.sqrt(1 - passed * passed)))
  return norm(reject(carry(to(edge), edge, arm), arm))
}

function arm(k: Skeleton, s: Side, chest: { u: V; f: V; r: V }, base: V) {
  const { o, F } = k
  const grip = value(o.grip ?? 'bar', s)
  const palm = () => norm(o.palm(s, k))
  /** The wrist, from what the hand is given as. */
  const wristOf = (held: V, along: V, face: V): V => {
    if (grip === 'flat') return held
    if (grip === 'bar') return sub(sub(held, mul(face, 0.02)), mul(along, size.palm))
    const tip = fingertip(value(o.fingers ?? [10, 90, 30], s))
    const inward = mul(cross(along, face), s)
    return sum(held, mul(face, -tip[0]), mul(along, -tip[1]), mul(inward, -tip[2]))
  }
  const bones = (shoulder: V) => {
    const given = o.arm?.(s, k)
    if (given) {
      const middle = add(shoulder, mul(norm(given[0]), size.arm))
      const fore = norm(given[1])
      // Which way the elbow points: away from where the forearm bends to; straight: as the elbow is asked to, else back.
      const bendsTo = reject(fore, norm(given[0]))
      const asked = o.elbow?.(s, k)
      const out = len(bendsTo) > 0.03 ? mul(norm(bendsTo), -1) : asked ? norm(reject(asked, norm(given[0]))) : mul(armFront(chest, s, norm(given[0])), -1)
      return { middle, end: add(middle, mul(fore, size.fore)), out, short: 0 }
    }
    const held = o.hand!(s, k)
    const pole = o.elbow?.(s, k) ?? mul(armFront(chest, s, norm(sub(held, shoulder))), -1)
    const along = grip === 'flat' ? undefined : o.point?.(s, k)
    const face = palm()
    if (grip === 'flat') return reach(shoulder, held, pole, size.arm, size.fore)
    if (along) {
      const Yw = norm(along)
      return reach(shoulder, wristOf(held, Yw, norm(reject(face, Yw))), pole, size.arm, size.fore)
    }
    if (grip === 'bar') return reach(shoulder, sub(held, mul(face, 0.02)), pole, size.arm, size.fore + size.palm)
    // On the fingertips without a direction: the hand goes on in line with the forearm, found in a few steps.
    let chain = reach(shoulder, held, pole, size.arm, size.fore)
    for (let i = 0; i < 6; i++) {
      const Yw = norm(sub(chain.end, chain.middle))
      chain = reach(shoulder, wristOf(held, Yw, norm(reject(face, Yw))), pole, size.arm, size.fore)
    }
    return chain
  }

  // The shoulder blade follows the arm: it rises and turns up as the arm goes overhead, and slides round the ribs as it
  // reaches ahead or back.
  let chain = bones(base)
  for (let i = 0; i < 2; i++) {
    const d = norm(sub(chain.middle, i ? k.sh(s) : base))
    const up = clamp(dot(d, chest.u))
    const raised = Math.acos(clamp(dot(d, chest.u), -1, 1)) / D // 180: hanging
    const round = 9 * dot(d, chest.f) + value(o.blade ?? 0, s)
    const rel = [-0.012 * cos(round) + size.shoulder * sin(round), size.shoulder * cos(round) + 0.012 * sin(round)]
    const Xs = add(mul(chest.f, cos(round)), mul(chest.r, -s * sin(round)))
    const Zs = add(mul(chest.f, sin(round)), mul(chest.r, s * cos(round)))
    const tip = 38 * smooth((150 - raised) / 150)
    F[`S${s}`] = {
      o: add(k.B(rel[0], 0.488, s * (rel[1] - 0.014 * up)), mul(chest.u, 0.062 * up - value(o.drop ?? 0, s))),
      X: Xs,
      Y: sub(mul(chest.u, cos(tip)), mul(Zs, sin(tip))),
      Z: add(mul(Zs, cos(tip)), mul(chest.u, sin(tip))),
    }
    const half = tip * 0.55
    F[`P${s}`] = { o: k.sh(s), X: Xs, Y: sub(mul(chest.u, cos(half)), mul(Zs, sin(half))), Z: add(mul(Zs, cos(half)), mul(chest.u, sin(half))) }
    chain = bones(k.sh(s))
  }
  const shoulder = k.sh(s)
  k.missed.hand = Math.max(k.missed.hand, chain.short)

  const Yh = norm(sub(chain.middle, shoulder))
  const Xh = mul(norm(reject(chain.out, Yh)), -1)
  const Zh = mul(cross(Yh, Xh), s)
  F[`H${s}`] = { o: shoulder, X: Xh, Y: Yh, Z: Zh }
  {
    // The deltoid wraps the shoulder from where the arm would hang, so it turns only a little with the upper arm's own twist.
    const neutral = armFront(chest, s, Yh)
    // Raised overhead the arm's front turns ahead again, by up to 40 degrees.
    const x0 = spin(neutral, Yh, -s * 40 * smooth(dot(Yh, chest.u)))
    const x = norm(reject(add(mul(x0, 0.67), mul(Xh, 0.33)), Yh))
    F[`Q${s}`] = { o: shoulder, X: x, Y: Yh, Z: mul(cross(Yh, x), s) }
  }
  const Yf = norm(sub(chain.end, chain.middle))
  F[`F${s}`] = { o: chain.middle, X: mul(cross(Zh, Yf), s), Y: Yf, Z: Zh }
  F[`E${s}`] = { o: chain.middle, X: norm(add(Xh, F[`F${s}`].X)), Y: norm(add(Yh, Yf)), Z: Zh }

  const Yw = norm(o.point?.(s, k) ?? Yf)
  const Xw = norm(reject(palm(), Yw))
  const wrist = add(chain.middle, mul(Yf, size.fore))
  F[`W${s}`] = { o: wrist, X: Xw, Y: Yw, Z: mul(cross(Yw, Xw), s) }
  const across = norm(o.axis?.(s, k) ?? cross(Yw, Xw))
  const face = grip === 'bar' ? norm(reject(Xw, across)) : Xw
  let held = wrist
  if (grip === 'bar') held = o.hand && !o.arm ? o.hand(s, k) : sum(wrist, mul(Yw, size.palm), mul(face, 0.02))
  if (grip === 'tips') held = place(k, s, ['W', ...fingertip(value(o.fingers ?? [10, 90, 30], s))])
  k.hands[s < 0 ? 0 : 1] = held
  k.hold[s] = { c: held, axis: across, palm: face, point: Yw }
}

function leg(k: Skeleton, s: Side, turn: number) {
  const { o, F } = k
  const pelvis = k.spine(0)
  const hip = add(o.pel, mul(k.R([0, 0, 1]), s * size.hip))
  let chain: { middle: V; end: V; out: V; short: number }
  let foot: Foot
  if (o.leg) {
    const [thigh, shin] = o.leg(s, k).map(norm)
    const middle = add(hip, mul(thigh, size.thigh))
    const back = reject(shin, thigh)
    // The knee points away from where the shin folds to; straight: as `knee` says, or where the pelvis faces, turned with
    // the thigh as the hip bends (up, when the leg is held out ahead).
    const ahead = o.knee?.(s, k) ?? add(mul(pelvis.f, -dot(thigh, pelvis.u)), mul(pelvis.u, dot(thigh, pelvis.f)))
    const out = len(back) > 0.03 ? mul(norm(back), -1) : norm(reject(ahead, thigh))
    chain = { middle, end: add(middle, mul(shin, size.shin)), out, short: 0 }
    foot = { ankle: chain.end, point: value(o.flex ?? 20, s), curl: value(o.curl ?? 0, s) }
  } else {
    foot = o.foot!(s, k)
    const toes = 'toe' in foot ? sub(foot.toe, foot.heel) : pelvis.f
    chain = reach(hip, foot.ankle, o.knee?.(s, k) ?? toes, size.thigh, size.shin)
  }
  k.missed.foot = Math.max(k.missed.foot, chain.short)
  const Yt = norm(sub(chain.middle, hip))
  const Xt = norm(reject(chain.out, Yt))
  const Zt = mul(cross(Yt, Xt), s)
  const Yk = norm(sub(chain.end, chain.middle))
  const Xk = mul(cross(Zt, Yk), s)
  F[`T${s}`] = { o: hip, X: Xt, Y: Yt, Z: Zt }
  F[`K${s}`] = { o: chain.middle, X: Xk, Y: Yk, Z: Zt }
  F[`G${s}`] = { o: hip, X: norm(add(pelvis.f, Xt)), Y: norm(sub(Yt, pelvis.u)), Z: mul(k.R([0, 0, 1]), s) }
  F[`N${s}`] = { o: chain.middle, X: norm(add(Xt, Xk)), Y: norm(add(Yt, Yk)), Z: Zt }

  let shoe: { ball: V; toe: V; heel: V }
  if ('point' in foot) {
    const a = foot.point
    const ahead = add(mul(Xk, cos(a)), mul(Yk, sin(a)))
    const down = sub(mul(Yk, cos(a)), mul(Xk, sin(a)))
    shoe = shoeOf(ahead, down, foot.curl ?? 0)
  } else shoe = foot
  k.shoe[s] = shoe
  const Xa = norm(sub(shoe.ball, shoe.heel))
  const Ya = norm(reject(shoe.heel, Xa))
  F[`A${s}`] = { o: chain.end, X: Xa, Y: Ya, Z: mul(cross(Ya, Xa), s) }
  void turn
}

/** Ball, toes and heel from the ankle, for a foot pointing `ahead` with its sole towards `down`; its toes bent up by `curl`. */
export function shoeOf(ahead: V, down: V, curl = 0) {
  const v = (x: number, y: number): V => add(mul(ahead, x), mul(down, y))
  const ball = v(0.125, 0.06)
  return {
    ball,
    toe: add(ball, add(mul(ahead, 0.06 * cos(curl) + 0.006 * sin(curl)), mul(down, 0.006 * cos(curl) - 0.06 * sin(curl)))),
    heel: v(-0.052, 0.061),
  }
}

/** A point in a bone's frame, or of the trunk ('B': y up from the hip joints), on the side s. */
export type Spot = ['B' | 'D' | 'S' | 'P' | 'H' | 'Q' | 'F' | 'E' | 'W' | 'T' | 'G' | 'N' | 'K' | 'A', number, number, number]

/** How far the forearm's lower end is turned with the hand. */
const turned = (k: Skeleton, s: Side) => {
  const [fore, hand] = [k.F[`F${s}`], k.F[`W${s}`]]
  const angle = Math.atan2(-dot(hand.Z, fore.X), dot(hand.Z, fore.Z))
  // From 20° with the palm turned up as far as it goes over -90° (the thumb up) to -195°, the palm down and past it.
  return angle > Math.PI / 2 ? angle - 2 * Math.PI : angle
}

export function place(k: Skeleton, s: Side, [n, x, y, z]: Spot): V {
  if (n === 'B') return k.B(x, y, z * s)
  if (n === 'D') return sum(k.F.D.o, mul(k.F.D.X, x), mul(k.F.D.Y, y), mul(k.F.D.Z, z * s))
  const f = k.F[`${n}${s}`]
  let [Xb, Zb] = [f.X, f.Z]
  if (n === 'F') {
    const a = turned(k, s) * smooth(y / 0.25)
    const [c, q] = [Math.cos(a), Math.sin(a)]
    ;[Xb, Zb] = [add(mul(Xb, c), mul(Zb, q)), sub(mul(Zb, c), mul(Xb, q))]
  }
  return sum(f.o, mul(Xb, x), mul(f.Y, y), mul(Zb, z))
}

/** The trunk's outline: at a height above the hips half its depth, half its width and how far ahead its middle is. */
const outline = [
  [-0.09, 0.03, 0.05, -0.005],
  [-0.06, 0.075, 0.085, -0.012],
  [-0.02, 0.083, 0.122, -0.012],
  [0.04, 0.084, 0.136, -0.012],
  [0.1, 0.078, 0.126, -0.006],
  [0.17, 0.074, 0.116, 0.002],
  [0.25, 0.082, 0.122, 0.003],
  [0.33, 0.093, 0.132, 0],
  [0.4, 0.094, 0.132, -0.006],
  [0.455, 0.082, 0.122, -0.014],
  [0.5, 0.062, 0.092, -0.02],
  [0.53, 0.05, 0.056, -0.018],
  [0.56, 0.05, 0.046, -0.012],
  [0.6, 0.05, 0.045, -0.006],
]
export function girth(y: number): [number, number, number] {
  let i = 0
  while (i < outline.length - 2 && outline[i + 1][0] < y) i++
  const [a, b] = [outline[i], outline[i + 1]]
  const t = smooth((y - a[0]) / (b[0] - a[0]))
  return [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)]
}

/** Which way is away from the bone at a spot. */
export function outward(k: Skeleton, s: Side, spot: Spot): V {
  const [n, x, y, z] = spot
  if (n === 'B') {
    const q = k.spine(y)
    const [a, b, middle] = girth(y)
    return norm(add(mul(q.f, (x - middle) / (a * a)), mul(q.r, (s * z) / (b * b))))
  }
  const core: Spot = n === 'S' || n === 'P' ? [n, 0, -0.03, -0.03] : n === 'D' ? [n, -0.01, y, 0] : [n, 0, y, 0]
  return norm(sub(place(k, s, spot), place(k, s, core)))
}

export const standard: Axes = [X, Y, [0, 0, 1]]
/** A point moved out of the trunk by at least m. */
export function clearTrunk(k: Skeleton, p: V, m: number): V {
  let best = k.samples[0]
  let nearest = 9
  for (const q of k.samples) {
    const d = Math.abs(dot(sub(p, q.c), q.u))
    if (d < nearest) [nearest, best] = [d, q]
  }
  const d = sub(p, best.c)
  const y = best.y + dot(d, best.u)
  if (y < -0.06 || y > 0.56) return p
  const [a, b, middle] = girth(y)
  const [x, z] = [dot(d, best.f) - middle, dot(d, best.r)]
  const q = Math.hypot(x / (a + m), z / (b + m))
  if (q >= 1 || q < 0.2) return p
  return sum(p, mul(best.f, x * (1 / q - 1)), mul(best.r, z * (1 / q - 1)))
}
/** A point moved out of a ball. */
export function clearBall(p: V, c: V, r: number): V {
  const l = len(sub(p, c))
  return l < r && l > 1e-4 ? add(c, mul(sub(p, c), r / l)) : p
}
export const between = at
