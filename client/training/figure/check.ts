// Whether a movement could be done for real: what must touch touches, nothing goes through anything, joints bend only as
// far as they do, the weight is over the feet, cables keep their length, bands stay tight and nothing jerks. For
// scripts/figure.ts (`npm run figures:check`, over every exercise); the app doesn't load it.
import { secondsOf, spread } from './figure.ts'
import { lengthOf } from './gear.ts'
import { muscles } from './muscles.ts'
import { type Mesh, build, surface } from './mesh.ts'
import { along, paceOf } from './pace.ts'
import { positionAt } from './player.ts'
import { armBehind, girth, solve } from './skeleton.ts'
import { type Gear, type Move, type Region, type Side, type Skeleton, sides } from './types.ts'
import { D, type V, add, at, clamp, cross, dot, len, mul, norm, reject, sub } from './vec.ts'

const LR = (s: Side) => (s > 0 ? 'R' : 'L')
const segment = (p: V, a: V, b: V) => {
  const d = sub(b, a)
  const h = clamp(dot(sub(p, a), d) / Math.max(1e-9, dot(d, d)))
  return { d: len(sub(p, add(a, mul(d, h)))), h }
}

/** What part of the body each point of the surface is of: worked out once, standing at ease, by the nearest bone. */
let regions: Region[] | undefined
export function regionsOf(): Region[] {
  if (regions) return regions
  const mesh = build(
    {
      pel: [0, 0.935, 0],
      p: 0,
      head: 0,
      palm: (s) => [0, 0, -s],
      grip: 'flat',
      point: () => [0, -1, 0],
      arm: (s) => [
        [0, -1, s * 0.5],
        [0, -1, s * 0.5],
      ],
      leg: (s) => [
        [0, -1, s * 0.12],
        [0, -1, s * 0.05],
      ],
      flex: 0,
      gear: () => [],
    },
    true,
  )
  const { skeleton: k, places, body } = mesh
  regions = []
  for (let i = 0; i < body; i++) {
    const p: V = [places[i * 6], places[i * 6 + 1], places[i * 6 + 2]]
    const s: Side = p[2] >= 0 ? 1 : -1
    const F = (n: 'S' | 'H' | 'F' | 'W' | 'T' | 'K' | 'A') => k.F[`${n}${s}`]
    const hip = F('T').o
    const y = p[1] - k.o.pel[1]
    const arms = [segment(p, F('H').o, F('F').o), segment(p, F('F').o, F('W').o), segment(p, F('W').o, add(F('W').o, mul(F('W').Y, 0.18)))]
    const legs = [segment(p, hip, F('K').o), segment(p, F('K').o, F('A').o)]
    const arm = Math.min(...arms.map((q) => q.d))
    const S = LR(s)
    if (y > 0.58) regions.push(y < 0.62 ? 'neck' : 'head')
    else if ((Math.abs(p[2]) > 0.3 && p[1] > 0.3) || (arm < 0.075 && Math.abs(p[2]) > 0.155)) {
      const which = arms.findIndex((q) => q.d === arm)
      const h = arms[which].h
      if (which === 0) regions.push(h < 0.12 ? `shoulder ${S}` : h > 0.88 ? `elbow ${S}` : `upper arm ${S}`)
      else if (which === 1) regions.push(h < 0.12 ? `elbow ${S}` : `forearm ${S}`)
      else regions.push(`hand ${S}`)
    } else if (y < -0.09) {
      const foot = sub(p, F('A').o)
      const ahead = dot(foot, F('A').X)
      if (foot[1] < 0.02 && (foot[1] < -0.02 || ahead > 0.04)) regions.push(ahead > 0.142 ? `toes ${S}` : ahead > 0.045 ? `ball ${S}` : `heel ${S}`)
      else if (legs[0].d <= legs[1].d) regions.push(legs[0].h > 0.88 ? `knee ${S}` : `thigh ${S}`)
      else regions.push(legs[1].h < 0.12 ? `knee ${S}` : `shin ${S}`)
    } else {
      const [, , middle] = girth(y)
      const x = p[0] - middle
      if (y > 0.5) regions.push('neck')
      else if (y < 0.08) regions.push('hips')
      else if (Math.abs(p[2]) > 0.112 && Math.abs(x) < 0.055) regions.push('flank')
      else regions.push(x > 0 ? (y > 0.32 ? 'chest' : 'belly') : y > 0.28 ? 'upper back' : 'low back')
    }
  }
  return regions
}

type Solid = { gear: Gear; low: V; high: V; distance: (p: V) => number; points: V[]; middle: V }
/** A piece of equipment as something solid: how far a point is from it (negative: inside), and points on it. */
export function solid(gear: Gear): Solid {
  const points: V[] = []
  let distance: (p: V) => number
  const round = (a: V, b: V, r: number) => {
    const axis = norm(sub(b, a))
    const u = norm(cross(axis, Math.abs(axis[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]))
    const v = cross(axis, u)
    const l = len(sub(b, a))
    for (let i = 0; i <= 10; i++)
      for (let j = 0; j < 12; j++)
        for (const q of i % 10 ? [1] : [1, 0.5])
          points.push(add(add(a, mul(axis, (l * i) / 10)), add(mul(u, Math.cos((j * Math.PI) / 6) * r * q), mul(v, Math.sin((j * Math.PI) / 6) * r * q))))
    return (p: V) => {
      const d = sub(p, a)
      const h = dot(d, axis)
      const [out, end] = [len(sub(d, mul(axis, h))) - r, Math.max(-h, h - l)]
      return out > 0 && end > 0 ? Math.hypot(out, end) : Math.max(out, end)
    }
  }
  const chain = (P: V[], r: number) => {
    for (const p of P)
      for (const n of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ] as V[])
        points.push(add(p, mul(n, r)))
    return (p: V) => Math.min(...P.slice(1).map((b, i) => segment(p, P[i], b).d)) - r
  }
  switch (gear.kind) {
    case 'box': {
      const { c, half, axes } = gear
      for (let a = -3; a <= 3; a++)
        for (let b = -3; b <= 3; b++)
          for (let q = -3; q <= 3; q++)
            if ([a, b, q].some((v) => Math.abs(v) === 3))
              points.push(add(c, add(mul(axes[0], (half[0] * a) / 3), add(mul(axes[1], (half[1] * b) / 3), mul(axes[2], (half[2] * q) / 3)))))
      distance = (p) => {
        const d = sub(p, c)
        const q = axes.map((axis, i) => Math.abs(dot(d, axis)) - half[i])
        const most = Math.max(...q)
        return most <= 0 ? most : Math.hypot(...q.map((v) => Math.max(0, v)))
      }
      break
    }
    case 'rod':
      distance = round(gear.a, gear.b, gear.r)
      break
    case 'disc':
      distance = round(sub(gear.c, mul(gear.axis, gear.h)), add(gear.c, mul(gear.axis, gear.h)), gear.r)
      break
    case 'line':
      distance = chain(gear.points, gear.r)
      break
    case 'band':
      distance = chain(gear.points, gear.h)
      break
    case 'turned': {
      const { c, axis, profile } = gear
      const [low, high] = [profile[0][1], profile.at(-1)![1]]
      const radius = (h: number) => {
        let i = 1
        while (i < profile.length - 1 && profile[i][1] < h) i++
        const [[r0, h0], [r1, h1]] = [profile[i - 1], profile[i]]
        return r0 + (r1 - r0) * clamp((h - h0) / Math.max(1e-6, h1 - h0))
      }
      const u = norm(cross(axis, Math.abs(axis[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]))
      const v = cross(axis, u)
      for (const [r, h] of profile)
        for (let j = 0; j < 12; j++)
          points.push(add(add(c, mul(axis, h)), add(mul(u, Math.cos((j * Math.PI) / 6) * r), mul(v, Math.sin((j * Math.PI) / 6) * r))))
      distance = (p) => {
        const d = sub(p, c)
        const h = dot(d, axis)
        const out = len(sub(d, mul(axis, h))) - radius(clamp(h, low, high))
        const end = Math.max(low - h, h - high)
        return out > 0 && end > 0 ? Math.hypot(out, end) : Math.max(out, end)
      }
    }
  }
  const [low, high]: [V, V] = [
    [9, 9, 9],
    [-9, -9, -9],
  ]
  for (const p of points) for (let i = 0; i < 3; i++) [low[i], high[i]] = [Math.min(low[i], p[i]), Math.max(high[i], p[i])]
  return { gear, low, high, distance: distance!, points, middle: at(low, high, 0.5) }
}

/** Head, trunk, and per side upper arm, forearm, hand, thigh, shin, foot: shares of the body's weight, at their middles. */
function weights(k: Skeleton): [number, V][] {
  const all: [number, V][] = [
    [0.081, k.F.D.o],
    [0.355, k.B(-0.012, 0.37, 0)],
    [0.142, k.B(-0.012, 0.05, 0)],
  ]
  for (const s of sides) {
    const F = (n: 'H' | 'F' | 'W' | 'T' | 'K' | 'A') => k.F[`${n}${s}`].o
    all.push([0.028, at(F('H'), F('F'), 0.436)], [0.016, at(F('F'), F('W'), 0.43)], [0.006, k.hands[s < 0 ? 0 : 1]])
    all.push([0.1, at(F('T'), F('K'), 0.433)], [0.0465, at(F('K'), F('A'), 0.433)], [0.0145, add(F('A'), mul(k.shoe[s].ball, 0.5))])
  }
  return all
}
/** How far a point (x, z) is outside the outline round others; negative: inside. */
function outside(p: [number, number], points: [number, number][]) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const turnOf = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (all: [number, number][]) => {
    const h: [number, number][] = []
    for (const q of all) {
      while (h.length > 1 && turnOf(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop()
      h.push(q)
    }
    return h.slice(0, -1)
  }
  const hull = [...half(sorted), ...half(sorted.reverse())]
  if (hull.length < 3) return Math.min(9, ...points.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])))
  let most = -9
  for (const [i, a] of hull.entries()) {
    const b = hull[(i + 1) % hull.length]
    most = Math.max(most, -turnOf(a, b, p) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1))
  }
  return most
}

const deg = (a: V, b: V) => Math.acos(clamp(dot(norm(a), norm(b)), -1, 1)) / D
/** The joints' angles, by name: what the limits below are given for. */
export function joints(k: Skeleton) {
  const out: Record<string, number> = { 'spine bend': k.o.bend ?? 0, 'spine twist': k.o.twist ?? 0, 'spine side': k.o.side ?? 0 }
  const [pelvis, chest] = [k.spine(0), k.spine(0.5)]
  const skull = k.F.D
  out['neck'] = deg(skull.Y, chest.u) * (dot(skull.Y, chest.f) < 0 ? -1 : 1)
  out['neck turn'] = deg(reject(skull.X, chest.u), chest.f)
  for (const s of sides) {
    const F = (n: 'H' | 'F' | 'W' | 'T' | 'K' | 'A') => k.F[`${n}${s}`]
    const S = LR(s)
    const thigh = F('T').Y
    const right = mul(pelvis.r, s)
    out[`hip flex ${S}`] = Math.atan2(dot(thigh, pelvis.f), -dot(thigh, pelvis.u)) / D
    out[`hip out ${S}`] = Math.asin(clamp(dot(thigh, right), -1, 1)) / D
    out[`knee ${S}`] = deg(thigh, F('K').Y)
    const foot = norm(k.shoe[s].ball)
    // 0: square to the shin
    out[`ankle point ${S}`] = 90 - deg(norm(sub(k.shoe[s].ball, k.shoe[s].heel)), F('K').Y) - 0 * foot[0]
    out[`ankle tip ${S}`] = Math.asin(clamp(dot(F('A').Z, F('K').Y), -1, 1)) / D
    const arm = F('H').Y
    // (an arm that points up behind the back has gone there past straight back)
    const behind = Math.asin(clamp(-dot(arm, chest.f), -1, 1)) / D
    out[`arm behind ${S}`] = behind > 45 && dot(arm, chest.u) > 0 ? 180 - behind : behind
    out[`arm across ${S}`] = Math.asin(clamp(-dot(arm, mul(chest.r, s)), -1, 1)) / D
    out[`elbow ${S}`] = deg(arm, F('F').Y)
    out[`wrist ${S}`] = deg(F('F').Y, F('W').Y)
    // how far the forearm is turned: 0 with the thumb towards the upper arm's front, + palm down
    const turn = Math.atan2(dot(F('W').Z, F('F').X), dot(F('W').Z, F('F').Z)) / D - 90
    out[`forearm turn ${S}`] = turn < -180 ? turn + 360 : turn
    out[`upper arm turn ${S}`] = armTurn(k, s, chest)
  }
  return out
}
/**
 * How far the upper arm is turned about itself, in degrees. Overhead, and behind that as in a bridge, by where its elbow
 * points: 0 out, 90 ahead, -90 back. (The front the arm brings up from hanging has turned half round there by itself, and
 * told an elbow that points ahead from one that points back the wrong way round.) Elsewhere from that front.
 */
function armTurn(k: Skeleton, s: Side, chest: { u: V; f: V; r: V }): number {
  const { X, Y: arm } = k.F[`H${s}`]
  if (dot(arm, chest.u) > 0.6 && dot(arm, chest.f) < 0.3) {
    const wide = norm(reject(mul(chest.r, s), arm))
    return Math.atan2(-dot(X, mul(cross(arm, wide), s)), -dot(X, wide)) / D
  }
  const front = k.F[`Q${s}`]
  return Math.atan2(dot(X, front.Z), dot(X, front.X)) / D
}
/** An arm straight up can't turn its elbow as far back as a lower one: its `upper arm turn` goes down to this only. */
const leastOverhead = -75
const straightUp = (k: Skeleton, s: Side) => dot(k.F[`H${s}`].Y, k.spine(0.5).u) > 0.9
/** How far behind the chest the body's weight stretches an arm it hangs from, in degrees (Move.stretched). */
const stretchedBehind = 80
/** How far joints go, of a supple grown-up. */
const limits: [RegExp, number, number][] = [
  [/^spine bend/, -45, 75],
  [/^spine twist/, -50, 50],
  [/^spine side/, -35, 35],
  [/^neck$/, -62, 58],
  [/^neck turn/, 0, 75],
  [/^hip flex/, -28, 135],
  [/^hip out/, -32, 58],
  [/^knee/, 0, 152],
  [/^ankle point/, -38, 62],
  [/^ankle tip/, -38, 38],
  [/^arm behind/, -90, armBehind],
  [/^arm across/, -90, 52],
  [/^elbow/, 0, 150],
  [/^wrist/, 0, 88],
  [/^forearm turn/, -110, 105],
  [/^upper arm turn/, -110, 105],
]

export type Report = { problems: string[]; notes: string[] }
const cm = (metres: number) => `${(metres * 100).toFixed(1)} cm`

/**
 * The equipment that can hold a body up: what stands on the floor, and what is joined to that. Not what the figure
 * itself holds up (`kg`), nor what hangs on a cable or a band.
 */
function standingParts(solids: Solid[]): Set<string> {
  const held = new Set(solids.filter((q) => q.gear.kg).map((q) => q.gear.part))
  const firm = solids.filter((q) => !held.has(q.gear.part) && q.gear.kind !== 'line' && q.gear.kind !== 'band')
  const standing = new Set(firm.filter((q) => q.low[1] < 0.02).map((q) => q.gear.part))
  for (let before = -1; before !== standing.size;) {
    before = standing.size
    for (const { gear } of firm) {
      if (gear.joins?.some((part) => standing.has(part))) standing.add(gear.part)
      if (standing.has(gear.part)) for (const { gear: other } of firm) if (gear.joins?.includes(other.part)) standing.add(other.part)
    }
  }
  return standing
}

/** Checks a movement at `steps` + 1 moments; the more steps, the surer. */
export function check(move: Move, { steps = 8 }: { steps?: number } = {}): Report {
  const problems = new Map<string, { how: number; text: string }>()
  const notes: string[] = []
  const problem = (key: string, how: number, text: string) => {
    if ((problems.get(key)?.how ?? -1) < how) problems.set(key, { how, text })
  }
  const region = regionsOf()
  const info = bodyInfo()
  const corners = build(move.pose(0), true).corners!
  const moments = Array.from({ length: steps + 1 }, (_, i) => i / steps)
  let first: Solid[] | undefined
  const cables = new Map<number, number>() // each one's length at the start
  const moved = new Map<string, number>()
  const overlaps = new Map<string, { how: number; t: number; a: number; b: number }>()
  const angles: Record<string, [number, number]> = {}

  for (const t of moments) {
    const at0 = `@${+t.toFixed(3)}`
    const mesh: Mesh = build(move.pose(t))
    const k = mesh.skeleton
    const { places } = mesh
    if (!places.every(Number.isFinite)) {
      problem('NaN', 9, `not a number in the surface ${at0}`)
      continue
    }
    if (k.missed.hand > 0.004) problem('hand', k.missed.hand, `a hand misses its place by ${cm(k.missed.hand)}: out of the arm's reach ${at0}`)
    if (k.missed.foot > 0.004) problem('foot', k.missed.foot, `a foot misses its place by ${cm(k.missed.foot)}: out of the leg's reach ${at0}`)

    const solids = k.gear.map(solid)
    first ??= solids
    if (solids.length !== first.length || k.gear.some((g, i) => g.kind !== first![i].gear.kind || sameShape(g) !== sameShape(first![i].gear)))
      problem('gear', 9, `the equipment has another number of pieces or points ${at0} than at 0: it must stay the same`)

    const standing = move.air ? new Set(solids.map((q) => q.gear.part)) : standingParts(solids)
    // the body against floor and equipment, and what touches what
    const nearest = new Map<string, number>()
    const support: [number, number][] = []
    const near = (r: Region, part: string, d: number) => {
      const key = `${r}|${part}`
      if (d < (nearest.get(key) ?? 9)) nearest.set(key, d)
    }
    for (let i = 0; i < mesh.body; i++) {
      const p: V = [places[i * 6], places[i * 6 + 1], places[i * 6 + 2]]
      const r = region[i]
      if (!move.air) {
        if (p[1] < 0.06) near(r, 'floor', p[1])
        if (p[1] < 0.01) support.push([p[0], p[2]])
      }
      for (const q of solids) {
        if (
          p[0] < q.low[0] - 0.05 ||
          p[1] < q.low[1] - 0.05 ||
          p[2] < q.low[2] - 0.05 ||
          p[0] > q.high[0] + 0.05 ||
          p[1] > q.high[1] + 0.05 ||
          p[2] > q.high[2] + 0.05
        )
          continue
        const d = q.distance(p)
        if (d > 0.05) continue
        near(r, q.gear.part, d)
        if (d < 0.01 && standing.has(q.gear.part)) support.push([p[0], p[2]])
        const hand = r.startsWith('hand')
        const allowed = q.gear.soft ? 0.02 : hand ? 0.011 : 0.006
        if (-d > allowed) problem(`${r} in ${q.gear.part}`, -d, `${r} (${info[i]}) goes ${cm(-d)} into the ${q.gear.part} ${at0}`)
      }
      if (!move.air && -p[1] > 0.006) problem(`${r} in floor`, -p[1], `${r} goes ${cm(-p[1])} into the floor ${at0}`)
    }
    for (const [r, wanted] of Object.entries(move.touch) as [Region, string | [string, number, number][]][])
      for (const [on, from, to] of typeof wanted === 'string' ? [[wanted, 0, 1] as const] : wanted) {
        if (t < from - 1e-6 || t > to + 1e-6) continue
        const gap = region.includes(on as Region) ? bodyGap(mesh, region, r, on as Region) : (nearest.get(`${r}|${on}`) ?? 0.05)
        if (gap > 0.007) problem(`${r} on ${on}`, gap, `${r} should touch the ${on} but is ${gap >= 0.05 ? 'over 5 cm' : cm(gap)} away ${at0}`)
      }
    // a foot, knee, elbow or hand that hovers just over the floor
    for (const [key, d] of nearest) {
      const [r, part] = key.split('|')
      if (part === 'floor' && d > 0.008 && d < 0.03 && /ball|heel|knee|elbow|hand|hips|head/.test(r) && !Object.keys(move.touch).some((x) => x === r))
        notes.push(`${r} is ${cm(d)} over the floor ${at0}: on purpose?`)
    }
    through(k, mesh, region, (key, how, text) => problem(key, how, `${text} ${at0}`))
    threads(k, mesh, corners, region, (key, how, text) => problem(key, how, `${text} ${at0}`))

    // the weight over what holds it up
    if (!move.held && !move.air) {
      const all = weights(k)
      for (const [i, g] of k.gear.entries())
        if (g.kg && solids[i].low[1] > 0.02 && !k.gear.some((o, j) => o.part === g.part && solids[j].low[1] < 0.02)) all.push([g.kg / 75, solids[i].middle])
      const total = all.reduce((sum, [w]) => sum + w, 0)
      const c: [number, number] = [all.reduce((sum, [w, p]) => sum + w * p[0], 0) / total, all.reduce((sum, [w, p]) => sum + w * p[2], 0) / total]
      // A step is a controlled fall: while one is under way the weight is between the feet, the one in the air too.
      if (move.steps?.some(([from, to]) => t >= from - 1e-6 && t <= to + 1e-6))
        for (let i = 0; i < mesh.body; i++) if (/^(ball|heel|toes) /.test(region[i])) support.push([places[i * 6], places[i * 6 + 2]])
      const out = support.length ? outside(c, support) : 9
      const swings = move.swing?.some(([from, to]) => t >= from - 1e-6 && t <= to + 1e-6)
      if (out > (swings ? 0.1 : 0.005))
        problem(
          'balance',
          out,
          `would fall: the weight's centre (x ${cm(c[0])}, z ${cm(c[1])}) is ${support.length ? `${cm(out)} outside what it stands on` : 'over nothing'} ${at0}`,
        )
    }

    for (const [name, a] of Object.entries(joints(k))) {
      const range = (angles[name] ??= [a, a])
      range[0] = Math.min(range[0], a)
      range[1] = Math.max(range[1], a)
      const limit = limits.find(([which]) => which.test(name))
      if (!limit) continue
      const raised = name.startsWith('upper arm turn') && straightUp(k, name.endsWith('L') ? -1 : 1)
      const least = raised ? leastOverhead : limit[1]
      const most = move.stretched && name.startsWith('arm behind') ? stretchedBehind : limit[2]
      if (a < least - 0.5 || a > most + 0.5) problem(name, Math.max(least - a, a - most), `${name} at ${a.toFixed(0)}° (goes from ${least} to ${most}) ${at0}`)
    }

    // the equipment: not through itself or the floor, cables as long as ever, bands tight
    for (const [i, q] of solids.entries()) {
      const low = q.low[1]
      if (!move.air && low < -0.004) problem(`${q.gear.part} in floor`, -low, `the ${q.gear.part} (${q.gear.kind}) goes ${cm(-low)} into the floor ${at0}`)
      if (q.gear.kind === 'line' && q.gear.mat !== 'band') {
        // (a rope, a strap or a chain is drawn as a curve, so a little less exactly than a cable)
        const l = lengthOf(q.gear.points)
        const cable = cables.get(i) ?? l
        cables.set(i, cable)
        if (Math.abs(l - cable) > (q.gear.taut ? 0.004 : 0.01))
          problem(
            q.gear.taut ? 'cable' : `${q.gear.part} line`,
            Math.abs(l - cable),
            `the ${q.gear.taut ? 'cable' : `${q.gear.part}'s line`} changes its length by ${cm(l - cable)} ${at0}`,
          )
      }
      if (q.gear.kind === 'band' && q.gear.slack) {
        const l = lengthOf(q.gear.points)
        if (l < q.gear.slack * 1.02)
          problem(
            `${q.gear.part} slack`,
            q.gear.slack - l + 1,
            `the ${q.gear.part} is slack (${cm(l)} between its ends, ${cm(q.gear.slack)} unstretched) ${at0}`,
          )
      }
      for (const [j, o] of solids.entries()) {
        if (i === j || q.gear.part === o.gear.part || q.gear.joins?.includes(o.gear.part) || o.gear.joins?.includes(q.gear.part)) continue
        const key = `${i}|${j}`
        const mv = len(sub(sub(q.middle, first[i].middle), sub(o.middle, first[j].middle)))
        moved.set(key, Math.max(moved.get(key) ?? 0, mv))
        if (q.high.some((h, a) => h < o.low[a]) || q.low.some((l, a) => l > o.high[a])) continue
        const deep = Math.max(...q.points.map((p) => -o.distance(p)))
        if (deep > 0.003 && deep > (overlaps.get(key)?.how ?? 0)) overlaps.set(key, { how: deep, t, a: i, b: j })
      }
    }
  }
  for (const [key, { how, t, a, b }] of overlaps) {
    const text = `the ${first![a].gear.part} (${first![a].gear.kind}) and the ${first![b].gear.part} (${first![b].gear.kind}) overlap by ${cm(how)} @${+t.toFixed(3)}`
    if (moved.get(key)! > 0.003) problem(`gear ${first![a].gear.part} ${first![b].gear.part}`, how, `${text}, and move against each other`)
    else notes.push(`${text}, both still`)
  }

  jumps(move, problem)
  jerks(move, problem)
  if (move.kind === 'loop') {
    const [a, b] = [solve(move.pose(0)), solve(move.pose(1))]
    const off = Math.max(...Object.keys(a.F).map((n) => len(sub(a.F[n as 'D'].o, b.F[n as 'D'].o))))
    if (off > 0.003) problem('loop', off, `a loop must end as it starts: t = 1 is ${cm(off)} off t = 0`)
  }
  for (const name of [...move.main, ...move.help])
    if (!muscles.some((m) => m.name === name || m.g === name)) problem(`muscle ${name}`, 9, `no muscle or group is called “${name}”`)
  const range = ([a, b]: [number, number]) => `${a.toFixed(0)}…${b.toFixed(0)}`
  for (const [name, a] of Object.entries(angles)) {
    if (name.endsWith(' R') || (Math.abs(a[0]) < 1 && Math.abs(a[1]) < 1)) continue
    const right = name.endsWith(' L') ? angles[name.replace(/L$/, 'R')] : undefined
    notes.push(right ? `${name.slice(0, -2)}: left ${range(a)}° right ${range(right)}°` : `${name} ${range(a)}°`)
  }
  return { problems: [...problems.values()].sort((a, b) => b.how - a.how).map((p) => p.text), notes: [...new Set(notes)] }
}
const sameShape = (g: Gear) => ('points' in g ? g.points.length : 'profile' in g ? g.profile.length : 'dished' in g && g.dished ? 1 : 0)

let names: string[] | undefined
/** What each point of the body is: its muscle's name, or skin. */
function bodyInfo() {
  if (names) return names
  const mesh = build(
    {
      pel: [0, 0.9, 0],
      p: 0,
      head: 0,
      palm: (s) => [0, 0, -s],
      arm: () => [
        [0, -1, 0],
        [0.1, -1, 0],
      ],
      leg: () => [
        [0, -1, 0],
        [0, -1, 0],
      ],
      gear: () => [],
    },
    true,
  )
  names = []
  for (let i = 0; i < mesh.body; i++) {
    const id = mesh.info![i * 8 + 2]
    names.push(id ? muscles[(id - 1) >> 1].name : mesh.info![i * 8 + 3] === surface.bone ? 'bone' : 'skin')
  }
  return names
}
function bodyGap(mesh: Mesh, region: Region[], a: Region, b: Region) {
  const of = (r: Region) => {
    const all: V[] = []
    for (let i = 0; i < mesh.body; i++) if (region[i] === r) all.push([mesh.places[i * 6], mesh.places[i * 6 + 1], mesh.places[i * 6 + 2]])
    const step = Math.ceil(all.length / 900)
    return all.filter((_, i) => i % step === 0)
  }
  const [P, Q] = [of(a), of(b)]
  let best = 9
  for (const p of P) for (const q of Q) best = Math.min(best, Math.abs(p[0] - q[0]) < best ? len(sub(p, q)) : 9)
  return Math.max(0, best - 0.006)
}

/**
 * Bands, cables and straps through the body. They are too thin for the body's points to show it, so the other way round:
 * a point on their way is inside when a line up from it and one down both leave the body more often than they enter it (both,
 * since a muscle's ends are open).
 */
function threads(k: Skeleton, mesh: Mesh, corners: Uint32Array, region: Region[], problem: (key: string, how: number, text: string) => void) {
  const P = mesh.places
  const on: { p: V; part: string; above: number; below: number }[] = []
  for (const g of k.gear) {
    if (g.kind !== 'line' && g.kind !== 'band') continue
    for (let i = 1; i < g.points.length; i++) {
      const [a, b] = [g.points[i - 1], g.points[i]]
      const n = Math.ceil(len(sub(b, a)) / 0.012)
      for (let j = 0; j < n; j++) on.push({ p: at(a, b, (j + 0.5) / n), part: g.part, above: 0, below: 0 })
    }
  }
  if (!on.length) return
  const [x0, x1, z0, z1] = [0, 2].flatMap((axis) => [Math.min(...on.map((q) => q.p[axis])), Math.max(...on.map((q) => q.p[axis]))])
  for (let c = 0; c < corners.length; c += 3) {
    const [a, b, d] = [corners[c] * 6, corners[c + 1] * 6, corners[c + 2] * 6]
    if (corners[c] >= mesh.body) break // (the equipment comes after the body)
    const [low, high] = [Math.min(P[a], P[b], P[d]), Math.max(P[a], P[b], P[d])]
    const [near, far] = [Math.min(P[a + 2], P[b + 2], P[d + 2]), Math.max(P[a + 2], P[b + 2], P[d + 2])]
    if (high < x0 || low > x1 || far < z0 || near > z1) continue
    const area = (P[b] - P[a]) * (P[d + 2] - P[a + 2]) - (P[d] - P[a]) * (P[b + 2] - P[a + 2])
    if (Math.abs(area) < 1e-12) continue
    for (const q of on) {
      const [x, y, z] = q.p
      if (x < low || x > high || z < near || z > far) continue
      const v = ((x - P[a]) * (P[d + 2] - P[a + 2]) - (P[d] - P[a]) * (z - P[a + 2])) / area
      const w = ((P[b] - P[a]) * (z - P[a + 2]) - (x - P[a]) * (P[b + 2] - P[a + 2])) / area
      if (v < 0 || w < 0 || v + w > 1) continue
      if (P[a + 1] + v * (P[b + 1] - P[a + 1]) + w * (P[d + 1] - P[a + 1]) > y) q.above += Math.sign(area)
      else q.below += Math.sign(area)
    }
  }
  for (const { p, part, above, below } of on) {
    if (above * below >= 0) continue
    let [depth, where] = [9, 0]
    for (let i = 0; i < mesh.body; i++) {
      const d = Math.hypot(P[i * 6] - p[0], P[i * 6 + 1] - p[1], P[i * 6 + 2] - p[2])
      if (d < depth) [depth, where] = [d, i]
    }
    // what a hand holds goes through the fist
    if (depth > 0.012 && !region[where].startsWith('hand'))
      problem(`${part} through ${region[where]}`, depth, `the ${part} runs ${cm(depth)} deep through the ${region[where]}`)
  }
}

/** The body through itself: arms and hands in trunk, head and legs; a leg in the other. */
function through(k: Skeleton, mesh: Mesh, region: Region[], problem: (key: string, how: number, text: string) => void) {
  const F = k.F
  const limb = (a: V, b: V, r: number) => (p: V) => r - segment(p, a, b).d
  for (let i = 0; i < mesh.body; i += 2) {
    const r = region[i]
    const arm = /^(hand|forearm|elbow)/.test(r)
    const leg = /^(shin|heel|ball|toes|knee)/.test(r)
    if (!arm && !leg) continue
    const p: V = [mesh.places[i * 6], mesh.places[i * 6 + 1], mesh.places[i * 6 + 2]]
    const s: Side = r.endsWith('R') ? 1 : -1
    const note = (what: string, depth: number, allowed: number) =>
      depth > allowed && problem(`${r} in ${what}`, depth, `${r} goes ${cm(depth)} into its own ${what}`)
    for (const o of sides) {
      if (arm || o !== s) {
        note(`thigh ${LR(o)}`, limb(at(F[`T${o}`].o, F[`K${o}`].o, 0.15), at(F[`T${o}`].o, F[`K${o}`].o, 0.9), 0.06)(p), 0.012)
        note(`shin ${LR(o)}`, limb(at(F[`K${o}`].o, F[`A${o}`].o, 0.1), F[`A${o}`].o, 0.036)(p), 0.012)
      }
      if (arm && o !== s) {
        note(`forearm ${LR(o)}`, limb(F[`F${o}`].o, at(F[`F${o}`].o, F[`W${o}`].o, 0.8), 0.026)(p), 0.012)
        note(`upper arm ${LR(o)}`, limb(F[`H${o}`].o, F[`F${o}`].o, 0.036)(p), 0.012)
      }
    }
    if (!arm) continue
    const d = sub(p, F.D.o)
    const h = Math.hypot(dot(d, F.D.X) / 0.092, dot(d, F.D.Y) / 0.104, dot(d, F.D.Z) / 0.071)
    if (h < 1) note('head', (1 - h) * 0.075, 0.006)
    // the trunk, at the height of the nearest piece of spine
    let best = k.samples[0]
    let near = 9
    for (const q of k.samples) {
      const off = Math.abs(dot(sub(p, q.c), q.u))
      if (off < near) [near, best] = [off, q]
    }
    if (near < 0.02 && best.y < 0.47 && best.y > -0.05) {
      const [a, b, middle] = girth(best.y)
      const v = sub(p, best.c)
      const q = Math.hypot((dot(v, best.f) - middle) / a, dot(v, best.r) / b)
      if (q < 1) note('trunk', (1 - q) * Math.min(a, b), 0.012)
    }
  }
}

const parts = { D: 'chest', S: 'shoulder', F: 'elbow', W: 'wrist', K: 'knee', A: 'ankle' }

/**
 * Joints whose speed changes at once as it is played: a limb that snaps straight, a foot that stops dead, a pose that
 * jumps. A quick start or a landing foot stays below 0.7 m/s from one fiftieth of a second to the next.
 */
function jerks(move: Move, problem: (key: string, how: number, text: string) => void) {
  const frame = 1 / 50
  const [seconds, pace] = [secondsOf(move), paceOf(move)]
  const before: Record<string, V[]> = {}
  for (let i = 0; i <= Math.round(seconds / frame) + 1; i++) {
    const way = positionAt(move.kind, seconds, i * frame, move.rest)
    const t = move.kind === 'loop' || move.kind === 'hold' ? way : along(pace.way, pace.times, way)
    const { F } = solve(move.pose(t))
    for (const name of Object.keys(F) as (keyof typeof F)[]) {
      const part = parts[name[0] as keyof typeof parts]
      if (!part) continue
      const [a, b] = (before[name] ??= [])
      const now = F[name].o
      const jerk = b ? len(sub(add(a, now), mul(b, 2))) / frame : 0
      const which = name === 'D' ? part : `${part} ${LR(name.endsWith('-1') ? -1 : 1)}`
      if (jerk > 0.8) problem(`jerk ${name}`, jerk, `the ${which} jerks by ${jerk.toFixed(1)} m/s as it is played @${+t.toFixed(3)}`)
      before[name] = b ? [b, now] : [...before[name], now]
    }
  }
}

/** Bones that turn too far from one worked-out pose to the next: a flip, or too few poses for the drawing to blend. */
function jumps(move: Move, problem: (key: string, how: number, text: string) => void) {
  const { times } = spread(move)
  let last = solve(move.pose(0))
  for (let i = 1; i < times.length; i++) {
    const k = solve(move.pose(times[i]))
    for (const name of Object.keys(k.F) as (keyof typeof k.F)[]) {
      const [a, b] = [last.F[name], k.F[name]]
      const turn = Math.max(deg(a.X, b.X), deg(a.Y, b.Y), deg(a.Z, b.Z))
      if (turn > 26)
        problem(
          `jump ${name}`,
          turn,
          `bone ${name} turns ${turn.toFixed(0)}° between t ${times[i - 1].toFixed(2)} and ${times[i].toFixed(2)}: a flip, or give it more keys`,
        )
    }
    last = k
  }
}
