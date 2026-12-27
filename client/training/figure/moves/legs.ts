import { anchor, arc, band, bench, box, disc, dumbbell, level, line, rod, step, wall, weightStack } from '../gear.ts'
import { ankleUp, hang, hipsOver, onBall, plant, within, wristUp } from '../stance.ts'
import { type Axes, type Foot, type Gear, type Move, type Pose, type Side, type Skeleton, sides } from '../types.ts'
import { shoeOf, size } from '../skeleton.ts'
import { type V, X, Y, Z, add, at, clamp, cos, front, lean, mix, mul, norm, reach, reject, sin, smooth, sub, sum } from '../vec.ts'

const calves = ['calves']
const down: V = [0, -1, 0]

/** The value between low and high where f, which rises, is 0. */
function solveFor(f: (x: number) => number, low: number, high: number) {
  let [a, b] = [low, high]
  for (let i = 0; i < 40; i++) {
    const middle = (a + b) / 2
    if (f(middle) < 0) a = middle
    else b = middle
  }
  return (a + b) / 2
}

// ---------- machines ----------

/**
 * A weight stack for a cable that comes level from `from` towards `away`: under a low wheel after `distance`, up, over a
 * wheel on top and down to the stack, which stands behind. `lift`: how far the cable has been pulled out.
 */
function stackOver(from: V, away: V, distance: number, lift: number, height = 1.45): { gear: Gear[]; route: V[] } {
  const r = 0.05
  const across: V = [0, 0, 1]
  const p = (d: number, y: number, z = 0): V => [from[0] + away[0] * d, y, from[2] + z]
  const turn = away[0] // which way round the wheels it goes
  const low = p(distance - r, from[1] + r)
  const top = p(distance + r, height - r)
  const { gear, top: stem } = weightStack(p(distance + 2 * r, 0), lift, { across, height, part: 'machine' })
  for (const s of sides)
    gear.push(
      rod('machine', p(distance + 0.02, 0.03, s * 0.17), p(distance + 0.02, height + 0.05, s * 0.17), 0.019),
      box('machine', p(distance + 0.06, 0.015, s * 0.17), [0.2, 0.015, 0.03]),
    )
  gear.push(
    box('machine', p(distance + 0.06, height + 0.045), [0.09, 0.02, 0.2]),
    box('machine', p(distance + 0.02, 0.05), [0.02, 0.02, 0.17]),
    rod('machine', add(low, [0, 0, -0.17]), add(low, [0, 0, 0.17]), 0.008, 'metal', { joins: ['pulley', 'cable'] }),
    rod('machine', add(top, [0, 0, -0.17]), add(top, [0, 0, 0.17]), 0.008, 'metal', { joins: ['pulley', 'cable'] }),
    disc('pulley', low, Z, r + 0.004, 0.012, 'plate', { joins: ['cable', 'machine'] }),
    disc('pulley', top, Z, r + 0.004, 0.012, 'plate', { joins: ['cable', 'machine'] }),
  )
  return { gear, route: [...arc(add(low, [0, -r, 0]), low, Z, 90 * turn, 8), ...arc(add(top, [-away[0] * r, 0, 0]), top, Z, -180 * turn, 12), stem] }
}
const cable = (points: V[], part = 'cable') => line(part, points, 0.0042, 'cable', { taut: true, joins: ['pulley', 'machine', 'stack', 'lever', 'cable'] })

/**
 * The lying leg curl. The bench ends at the knees; the lever turns in line with them, on the far side, and carries the
 * roller behind the ankles. A cable winds up on the lever's wheel by as much as the weights rise.
 */
const curlBench = 0.62
function legCurlMachine(k: Skeleton, bend: number, start: number): Gear[] {
  const { o: knee, X: shinFront, Y: shin } = k.F.K1
  const z = -0.25
  const pivot: V = [knee[0], knee[1], z]
  const roller = sum([knee[0], knee[1], 0], mul(shin, 0.365), mul(shinFront, -0.088))
  const wheel = 0.09
  const lift = ((bend - start) * Math.PI * wheel) / 180
  // the cable goes straight down and along the floor, out of the way of the arm
  const low: V = [pivot[0], wheel + 0.065, z]
  const { gear, route } = stackOver(add(low, [0, -wheel, 0]), X, 1.4, 0.012 + lift)
  const elbow = add(pivot, mul(shin, 0.3))
  const seat = curlBench - 0.035
  return [
    ...gear,
    cable([...arc(add(pivot, [-wheel, 0, 0]), pivot, Z, -(40 + bend - start), 14).reverse(), ...arc(add(low, [-wheel, 0, 0]), low, Z, 90, 10), ...route]),
    disc('pulley', low, Z, wheel - 0.004, 0.011, 'plate', { joins: ['cable', 'machine'] }),
    rod('machine', add(low, [0, 0, -0.05]), add(low, [0, 0, 0.018]), 0.01, 'metal', { joins: ['pulley', 'cable'] }),
    box('machine', [0.135, seat, 0], [0.52, 0.035, 0.16], 'pad', level, { r: 0.014 }),
    box('machine', [0.13, seat - 0.055, 0], [0.45, 0.02, 0.035]),
    rod('machine', [-0.28, 0.04, 0], [-0.28, seat - 0.05, 0], 0.026),
    rod('machine', [0.48, 0.04, 0], [0.48, seat - 0.05, 0], 0.026),
    box('machine', [0.41, 0.022, 0], [0.73, 0.022, 0.03]),
    box('machine', [-0.3, 0.02, 0], [0.03, 0.02, 0.27]),
    box('machine', [1.05, 0.022, -0.125], [0.03, 0.022, 0.13]),
    // the post that holds the pivot
    rod('machine', [pivot[0], 0.03, z - 0.05], [pivot[0], pivot[1] + 0.03, z - 0.05], 0.021, 'metal', { joins: ['lever'] }),
    box('machine', [pivot[0] + 0.06, 0.02, z / 2 - 0.02], [0.03, 0.02, 0.17]),
    ...sides.flatMap((s) => [
      rod('machine', [0.6, 0.53, s * 0.06], [0.6, 0.47, s * 0.23], 0.012),
      rod('machine', [0.57, 0.47, s * 0.23], [0.73, 0.47, s * 0.23], 0.0145),
    ]),
    disc('lever', pivot, Z, wheel - 0.004, 0.011, 'plate', { joins: ['cable', 'machine'] }),
    rod('lever', add(pivot, [0, 0, -0.03]), add(pivot, [0, 0, 0.03]), 0.022, 'metal', { joins: ['cable', 'machine'] }),
    rod('lever', add(pivot, [0, 0, 0.02]), [elbow[0], elbow[1], z + 0.02], 0.016, 'metal', { joins: ['cable'] }),
    rod('lever', [elbow[0], elbow[1], z + 0.02], [roller[0], roller[1], z + 0.02], 0.016),
    rod('lever', [roller[0], roller[1], z], [roller[0], roller[1], 0.17], 0.012),
    rod('lever', [roller[0], roller[1], -0.19], [roller[0], roller[1], 0.16], 0.043, 'pad', { soft: true }),
  ]
}

/** The lever of the standing calf raise: from its pivot in front, over the weights, to the pads on the shoulders. */
const calfLever = { pivot: [0.86, 1.575, 0] as V, long: 0.86, stack: 0.4 }
function standingCalfMachine(tip: number, startTip: number): Gear[] {
  const { pivot, long, stack } = calfLever
  const along: V = [-cos(tip), sin(tip), 0]
  const up: V = [sin(tip), cos(tip), 0]
  const p = (d: number, z = 0, h = 0) => sum(pivot, mul(along, d), mul(up, h), [0, 0, z])
  // the weights hang on the lever: as its arm rises they do
  const linkLength = 0.98
  const x = pivot[0] - stack
  const stemAt = (a: number) => {
    const hook = add(pivot, mul([-cos(a), sin(a), 0], stack))
    return hook[1] - Math.sqrt(linkLength ** 2 - (hook[0] - x) ** 2)
  }
  const { gear, top } = weightStack([x, 0, 0], 0.012 + stemAt(tip) - stemAt(startTip), { height: 1.3, part: 'machine' })
  const axes: Axes = [mul(along, -1), up, Z]
  for (const s of sides)
    gear.push(
      box('lever', p(long, s * 0.155, -0.005), [0.075, 0.026, 0.05], 'pad', axes, { r: 0.014 }),
      box('lever', p(long, s * 0.155, 0.028), [0.06, 0.006, 0.04], 'metal', axes),
      rod('lever', p(long + 0.05, s * 0.155, 0.045), p(0.56, s * 0.155, 0.045), 0.0145),
      rod('lever', p(0.56, s * 0.155, 0.045), p(0.42, s * 0.03, 0), 0.0145),
      rod('machine', [pivot[0], 0.03, s * 0.075], [pivot[0], pivot[1] + 0.03, s * 0.075], 0.021, 'metal', { joins: ['lever'] }),
      box('machine', [0.35, 0.015, s * 0.2], [0.55, 0.015, 0.025]),
    )
  gear.push(
    box('lever', p(0.21, 0), [0.23, 0.026, 0.02], 'metal', axes, { joins: ['cable', 'machine'] }),
    rod('lever', add(pivot, [0, 0, -0.05]), add(pivot, [0, 0, 0.05]), 0.024, 'metal', { joins: ['machine'] }),
    rod('machine', add(pivot, [0, 0, -0.095]), add(pivot, [0, 0, 0.095]), 0.012, 'metal', { joins: ['lever'] }),
    box('machine', [pivot[0], 0.02, 0], [0.04, 0.02, 0.22]),
    box('machine', [(x + pivot[0]) / 2, 1.3, 0], [(pivot[0] - x) / 2 + 0.03, 0.014, 0.1], 'metal', level, { joins: ['cable'] }),
    cable([p(stack), top]),
    box('step', [0.12, 0.06, 0], [0.14, 0.06, 0.23], 'wood', level, { r: 0.008, joins: ['machine'] }),
  )
  return gear
}

/** The seated calf raise: a lever from a post in front, its roller on the thighs just above the knees, with plates on it. */
const seatedPivot: V = [1.02, 0.7, 0]
const seatedLong = 0.65
/** Which way the lever points when its roller lies on the thighs, and what is up from it. */
function seatedCalfLever(hip: V, ankle: V) {
  const { middle, out } = reach(hip, ankle, [0.3, 1, 0], size.thigh, size.shin)
  const thighFront = norm(reject(out, norm(sub(middle, hip))))
  const over = (tip: number) => {
    const roller = sum(seatedPivot, [-seatedLong * cos(tip), seatedLong * sin(tip), 0])
    return (roller[0] - hip[0]) * thighFront[0] + (roller[1] - hip[1]) * thighFront[1] - 0.112
  }
  const tip = solveFor(over, -40, 40)
  return { along: [-cos(tip), sin(tip), 0] as V, up: [sin(tip), cos(tip), 0] as V }
}
function seatedCalfMachine({ along, up }: { along: V; up: V }): Gear[] {
  const [pivot, long] = [seatedPivot, seatedLong]
  const p = (d: number, z = 0, h = 0) => sum(pivot, mul(along, d), mul(up, h), [0, 0, z])
  const axes: Axes = [mul(along, -1), up, Z]
  return [
    rod('lever', p(long, -0.2), p(long, 0.2), 0.046, 'pad', { soft: true }),
    rod('lever', p(long, -0.215), p(long, 0.215), 0.012),
    ...sides.flatMap((s) => [
      rod('lever', p(long, s * 0.21), p(long - 0.1, s * 0.21, 0.09), 0.014),
      // the handles, and the pin with the plates
      rod('lever', p(long - 0.1, s * 0.21, 0.09), p(long - 0.1, s * 0.03, 0.09), 0.0145),
      rod('lever', p(0.3, 0, 0.02), p(0.3, s * 0.14, 0.02), 0.0245),
      disc('lever', p(0.3, s * 0.06, 0.02), Z, 0.15, 0.018, 'plate', { dished: true }),
      disc('lever', p(0.3, s * 0.098, 0.02), Z, 0.15, 0.018, 'plate', { dished: true }),
      rod('machine', [pivot[0], 0.03, s * 0.07], [pivot[0], pivot[1] + 0.03, s * 0.07], 0.021, 'metal', { joins: ['lever'] }),
    ]),
    box('lever', p((long - 0.1) / 2, 0, 0.045), [(long - 0.1) / 2 + 0.01, 0.02, 0.022], 'metal', axes),
    rod('lever', add(pivot, [0, 0, -0.045]), add(pivot, [0, 0, 0.045]), 0.03, 'metal', { joins: ['machine'] }),
    rod('machine', add(pivot, [0, 0, -0.09]), add(pivot, [0, 0, 0.09]), 0.012, 'metal', { joins: ['lever'] }),
    box('machine', [-0.03, 0.47, 0], [0.19, 0.03, 0.17], 'pad', level, { r: 0.014 }),
    rod('machine', [-0.03, 0.03, 0], [-0.03, 0.45, 0], 0.028),
    box('machine', [0.45, 0.02, 0], [0.62, 0.02, 0.03]),
    box('machine', [-0.13, 0.017, 0], [0.03, 0.017, 0.24]),
    box('machine', [1.05, 0.017, 0], [0.03, 0.017, 0.24]),
    box('step', [0.62, 0.07, 0], [0.13, 0.03, 0.22], 'wood', level, { r: 0.006, joins: ['machine'] }),
    ...sides.map((s) => box('step', [0.62, 0.02, s * 0.19], [0.13, 0.02, 0.02], 'metal', level, { joins: ['machine'] })),
  ]
}

/**
 * The 45 degree leg press, for hips at `hip`: a back rest, and a sled with the foot plate that slides on two rails.
 * `out`: how far from the hips the plate's face is; `edge`: where its lower edge is, up the plate from the hips' line.
 */
const press = { slope: [Math.SQRT1_2, Math.SQRT1_2, 0] as V, face: [-Math.SQRT1_2, Math.SQRT1_2, 0] as V, back: -48 }
function legPress(hip: V, out: number, edge: number): Gear[] {
  const { slope: d, face: e, back } = press
  const p = (a: number, b: number, z = 0) => sum(hip, mul(d, a), mul(e, b), [0, 0, z])
  const [u, w] = [lean(back), front(back)]
  const b = (y: number, x: number, z = 0) => sum(hip, mul(u, y), mul(w, x), [0, 0, z])
  const plateAxes: Axes = [e, d, Z]
  const backAxes: Axes = [w, u, Z]
  const parts: Gear[] = [
    box('sled', p(out + 0.018, edge + 0.22), [0.22, 0.018, 0.25], 'metal', plateAxes, { r: 0.006 }),
    box('machine', b(0.36, -0.157), [0.035, 0.42, 0.17], 'pad', backAxes, { r: 0.014 }),
    box('machine', b(-0.165, 0.0), [0.15, 0.035, 0.17], 'pad', backAxes, { r: 0.014 }),
    box('machine', b(0.2, -0.212), [0.02, 0.4, 0.05], 'metal', backAxes),
    rod('machine', b(0.5, -0.2), [-0.6, 0.03, 0], 0.02),
    rod('machine', b(-0.14, -0.2), [b(-0.14, -0.2)[0], 0.02, 0], 0.02),
    box('machine', [0.24, 0.02, 0], [0.84, 0.019, 0.025]),
    box('machine', [-0.6, 0.02, 0], [0.025, 0.02, 0.335]),
    box('machine', [1.08, 0.02, 0], [0.025, 0.02, 0.335]),
  ]
  for (const s of sides) {
    const [top, foot] = [p(1.24, -0.33, s * 0.31), p(-0.235, -0.33, s * 0.31)]
    const grip = b(-0.075, 0.075, s * 0.27)
    parts.push(
      rod('machine', foot, top, 0.017, 'metal', { joins: ['sled'] }),
      rod('machine', top, [top[0], 0.02, top[2]], 0.02),
      box('machine', [0.24, 0.02, s * 0.31], [0.84, 0.02, 0.025]),
      rod('machine', add(grip, mul(w, -0.062)), add(grip, mul(w, 0.07)), 0.0145),
      rod('machine', add(grip, mul(w, -0.062)), add([grip[0], 0, grip[2]], add(mul(w, -0.062), [0, 0.05, 0])), 0.012),
      // the sled's cheeks down to the bushes on the rails, and the pins with its plates
      box('sled', p(out + 0.076, (edge - 0.355) / 2 + 0.11, s * 0.27), [(edge + 0.355) / 2 + 0.11, 0.04, 0.012], 'metal', plateAxes),
      box('sled', p(out + 0.14, edge + 0.16, s * 0.23), [0.02, 0.12, 0.012], 'metal', plateAxes),
      rod('sled', p(out - 0.03, -0.33, s * 0.31), p(out + 0.17, -0.33, s * 0.31), 0.027, 'metal', { joins: ['machine'] }),
      rod('sled', p(out + 0.23, edge + 0.16, s * 0.2), p(out + 0.23, edge + 0.16, s * 0.45), 0.0245),
      disc('sled', p(out + 0.23, edge + 0.16, s * 0.33), Z, 0.165, 0.02, 'plate', { dished: true }),
      disc('sled', p(out + 0.23, edge + 0.16, s * 0.375), Z, 0.165, 0.02, 'plate', { dished: true }),
    )
  }
  return parts
}

/**
 * The hip abduction machine. Under each hip joint its lever turns about an upright pivot; it carries the cushion at the
 * outside of the knee and the rest for the foot. Both wind up a cable to the weights behind the back rest.
 */
const abductionSeat = 0.48
function abductionMachine(k: Skeleton, open: number, start: number): Gear[] {
  const wheel = 0.065
  const y = 0.335
  const lift = ((open - start) * Math.PI * wheel) / 180
  const parts: Gear[] = []
  const inner = (s: Side): V => [0, y, s * (0.1 - wheel)]
  const { gear, route } = stackOver([0, y, 0], [-1, 0, 0], 0.5, 0.012 + lift, 1.35)
  parts.push(...gear)
  for (const s of sides) {
    const pivot: V = [0, y, s * 0.1]
    const hip = k.F[`T${s}`].o
    const ankle = k.F[`A${s}`].o
    const along: V = [cos(open), 0, s * sin(open)]
    const out: V = [-sin(open), 0, s * cos(open)]
    const p = (a: number, height: number, b: number): V => {
      const q = sum(hip, mul(along, a), mul(out, b))
      return [q[0], height, q[2]]
    }
    const axes: Axes = [out, Y, mul(along, s)]
    const knee = k.F[`K${s}`].o[1]
    parts.push(
      cable([
        ...arc(inner(s), pivot, [0, -s, 0], 40 + open - start, 10).reverse(),
        ...route.map((q): V => [q[0], q[1], s * (0.1 - wheel) * (q === route.at(-1) ? 0.3 : 1)]),
      ]),
      disc('lever', pivot, Y, wheel - 0.004, 0.011, 'plate', { joins: ['cable', 'machine'] }),
      rod('lever', add(pivot, [0, -0.03, 0]), add(pivot, [0, 0.03, 0]), 0.022, 'metal', { joins: ['cable', 'machine'] }),
      rod('machine', [0, 0.03, s * 0.1], [0, y - 0.02, s * 0.1], 0.015, 'metal', { joins: ['lever', 'cable'] }),
      rod('lever', add(pivot, [0, 0.022, 0]), p(0.36, y + 0.022, 0.135), 0.016, 'metal', { joins: ['cable', 'machine'] }),
      rod('lever', p(0.36, y + 0.022, 0.135), p(0.36, knee + 0.03, 0.135), 0.016),
      box('lever', p(0.36, knee + 0.01, 0.127), [0.008, 0.07, 0.09], 'metal', axes),
      box('lever', p(0.36, knee + 0.01, 0.101), [0.025, 0.085, 0.11], 'pad', axes, { r: 0.014 }),
      // down to the foot rest
      rod('lever', p(0.36, y + 0.022, 0.135), p(0.4, ankle[1] - ankleUp - 0.012, 0.135), 0.013),
      box('lever', p(0.47, ankle[1] - ankleUp - 0.012, 0.045), [0.1, 0.012, 0.15], 'metal', axes),
      rod('machine', [-0.075, 0.44, s * 0.17], [-0.075, 0.44, s * 0.27], 0.012),
      rod('machine', [-0.075, 0.44, s * 0.27], [-0.075, 0.53, s * 0.27], 0.012),
      rod('machine', [-0.08, 0.53, s * 0.27], [0.06, 0.53, s * 0.27], 0.0145),
    )
  }
  const pad = tiltedBack(-8)
  parts.push(
    box('machine', [0.03, abductionSeat - 0.03, 0], [0.19, 0.03, 0.18], 'pad', level, { r: 0.014 }),
    box('machine', [-0.03, 0.4, 0], [0.12, 0.018, 0.17]),
    box('machine', add([0, abductionSeat + 0.113, 0], add(mul(pad[0], -0.146), mul(pad[1], 0.32))), [0.032, 0.32, 0.16], 'pad', pad, { r: 0.014 }),
    box('machine', add([0, abductionSeat + 0.113, 0], add(mul(pad[0], -0.186), mul(pad[1], 0.22))), [0.01, 0.4, 0.04], 'metal', pad),
    rod('machine', [-0.11, 0.03, 0], [-0.11, 0.41, 0], 0.028),
    box('machine', [-0.28, 0.022, 0], [0.32, 0.022, 0.03]),
    box('machine', [0.0, 0.02, 0], [0.03, 0.02, 0.26]),
  )
  return parts
}
const tiltedBack = (degrees: number): Axes => [front(degrees), lean(degrees), Z]

// ---------- calf raises ----------

/**
 * The edge of the step under the balls of the feet, the body straight above them: what all raises on a step share.
 * `aside`: how far to the side of its hip joint a foot stands.
 */
function onStep(t: number, top: number, aside = 0) {
  const lift = mix(-17, 42, t)
  const ankle = onBall(1, [0, top, 0], lift).ankle
  const p = mix(8.3, 3.8, t) // the weight stays over the balls of the feet
  return { lift, p, pel: add([ankle[0], ankle[1], 0], mul(lean(p), Math.sqrt(0.8592 ** 2 - aside ** 2))) }
}
/** The left hand open on a wall whose face is at `x`, for balance; the right arm hangs. */
const wallHand = (pel: V, x: number, y: number, z: number): Pick<Pose, 'hand' | 'elbow' | 'palm' | 'point'> => ({
  hand: (s, k) => (s < 0 ? [x - wristUp, y, pel[2] + z] : add(k.sh(s), [0.03, -0.535, 0.07])),
  point: (s) => (s < 0 ? [0, 1, 0.12] : [0.12, -1, 0.02]),
  palm: (s) => (s < 0 ? X : [-0.25, 0, -1]),
  elbow: (s) => (s < 0 ? [-0.2, -1, -0.5] : [-1, 0, 0.3]),
})

const stepTop = 0.12
const stepGear = () => step([0.18, 0, 0], stepTop, [0.2, 0.3])

/**
 * Hips lifted off the floor from lying on the back, the hips' end of the spine `rise` degrees up. The shoulder blades stay
 * where they are and carry it: the ribs tip up far less, so neck and head can stay down.
 */
const onBlades = (rise: number) => {
  const p = -90 - rise
  const [bend, from] = [rise * 0.75, 0.2]
  let up: V = [0, 0, 0]
  for (let y = 0.005; y < 0.49; y += 0.01) up = add(up, mul(lean(p + bend * smooth((y - from) / 0.3)), 0.01))
  return { pel: sub([-0.49, mix(0.118, 0.125, smooth((rise - 3) / 20)), 0], up), p, bend, from }
}

/** On the back, the arms beside the body with the palms on the floor. */
const armsBeside = {
  head: -91,
  nod: 0,
  grip: 'flat',
  palm: () => down,
  point: () => X,
  hand: (s: Side): V => [0.045, wristUp, s * 0.27],
  elbow: (s: Side): V => [0, -0.35, s],
} satisfies Partial<Pose>

/**
 * The hips held up in the line from the shoulders to the knees while the heels slide away on a towel (sliding leg curls,
 * on both legs or one): the trunk, the foot of a leg at z, and the towel (its middle, half its width).
 */
function heelsSlide(t: number) {
  const tip = mix(8, 58, t) // the toes come up as the shins go down
  const heel = 0.012 + 0.014 + 0.061 * cos(tip) + 0.052 * sin(tip)
  const legsFor = (rise: number) => {
    const { pel } = onBlades(rise)
    const far = 2 * size.thigh * cos(mix(97, 13, smooth(t)) / 2) // the knees end almost straight
    const ankle: V = [pel[0] + Math.sqrt(far ** 2 - (pel[1] - heel) ** 2), heel, 0]
    return { pel, ankle, knee: reach(pel, ankle, Y, size.thigh, size.shin).middle }
  }
  const shoulder: V = [-0.49, 0.118, 0]
  const rise = solveFor(
    (rise) => {
      const { pel, knee } = legsFor(rise)
      return pel[1] - 0.015 * t - mix(shoulder[1], knee[1], (pel[0] - shoulder[0]) / (knee[0] - shoulder[0]))
    },
    0,
    40,
  )
  const { ankle } = legsFor(rise)
  return {
    lifted: onBlades(rise),
    foot: (z: number): Foot => ({ ankle: add(ankle, [0, 0, z]), ...shoeOf([cos(tip), sin(tip), 0], [sin(tip), -cos(tip), 0]) }),
    towel: (z: number, half: number) => box('towel', [ankle[0] - 0.02 + 0.03 * t, 0.006, z], [0.12, 0.006, half], 'color', level, { r: 0.005 }),
  }
}

/** Kneeling with the heels held: hips and trunk one line from the knees, `down` degrees from upright. */
const kneelPad = 0.05
const kneeUp = kneelPad + 0.062
function heelsHeld(t: number, lowest: number) {
  const p = mix(2, lowest, t)
  return { p, pel: add([0, kneeUp, 0], mul(lean(p), 0.43)) }
}
/** What holds the heels: a padded bar on a low stand that is bolted to the floor; and the pad for the knees. */
function heelHold(): Gear[] {
  const [x, y] = [-0.385, kneeUp + 0.093]
  const parts: Gear[] = [
    box('knee pad', [-0.13, kneelPad / 2, 0], [0.24, kneelPad / 2, 0.2], 'pad', level, { r: 0.012 }),
    rod('stand', [x, y, -0.2], [x, y, 0.2], 0.043, 'pad', { soft: true }),
    rod('stand', [x, y, -0.3], [x, y, 0.3], 0.0145),
  ]
  for (const s of sides)
    parts.push(
      rod('stand', [x, 0.02, s * 0.29], [x, y, s * 0.29], 0.02),
      box('stand', [x, 0.007, s * 0.32], [0.14, 0.007, 0.09]),
      ...[-0.105, 0.105].flatMap((ahead) => [-0.055, 0.055].map((out) => disc('stand', [x + ahead, 0.02, s * 0.32 + out], Y, 0.016, 0.008, 'plate'))),
    )
  return parts
}
const kneelingLegs = {
  leg: (_s: Side, k: Skeleton): [V, V] => [mul(lean(k.o.p), -1), [-1, 0, 0]],
  flex: 47,
}

/** Lying face down with the thighs level, shins bent up by `bend` degrees from straight. */
const proneLegs = (thighDown: number, bend: number, z = 0): [V, V] => [
  [-cos(thighDown), -sin(thighDown), z],
  [-cos(bend - thighDown), sin(bend - thighDown), z],
]

export const legs: Record<string, Move> = {
  'leg-curl': {
    kind: 'lift',
    yaw: -24,
    pitch: 18,
    main: ['hams'],
    help: [],
    touch: { hips: 'machine', chest: 'machine', 'thigh L': 'machine', 'thigh R': 'machine', 'shin L': 'lever', 'shin R': 'lever' },
    pose(t) {
      const bend = mix(8, 122, t)
      return {
        pel: [0, curlBench + 0.106, 0],
        p: 87.5,
        head: 84,
        palm: (s) => [0, 0, -s],
        axis: () => X,
        hand: (s) => [0.65, 0.47, s * 0.23],
        elbow: (s) => [-0.4, -0.2, s],
        leg: () => proneLegs(5, bend),
        flex: 4,
        gear: (k) => legCurlMachine(k, bend, 8),
      }
    },
  },
  'nordic-curl': {
    kind: 'rep',
    yaw: -24,
    main: ['hams'],
    help: [],
    held: 'the padded bar over the heels, bolted to the floor',
    touch: { 'knee L': 'knee pad', 'knee R': 'knee pad', 'shin L': 'stand', 'shin R': 'stand' },
    pose(t) {
      const { p, pel } = heelsHeld(t, 66)
      return {
        pel,
        p,
        head: p * 0.85,
        grip: 'flat',
        // the hands wait before the chest, and go ahead as the floor comes nearer
        palm: () => norm(add(mul(front(p), 1), [0, -0.5 * t, 0])),
        point: (s) => norm(sum(mul(lean(p), 1), mul(front(p), 0.35 * t), [0, 0, -s * 0.15])),
        hand: (s, k) => k.B(mix(0.22, 0.34, t), mix(0.36, 0.42, t), s * 0.2),
        elbow: (s) => add(mul(lean(p), -1), [0, 0, s * 0.55]),
        ...kneelingLegs,
        gear: heelHold,
      }
    },
  },
  'negative-nordic-curl': {
    // Down slowly on the hamstrings, up again on the hands: so not the same way back, but a round. The hands push the chest
    // up, walk in while the hips go back towards the heels, and let go once the weight is behind the knees.
    kind: 'loop',
    seconds: 10,
    keys: 80,
    yaw: -24,
    main: ['hams'],
    help: [],
    held: 'the padded bar over the heels, bolted to the floor',
    touch: {
      'knee L': 'knee pad',
      'knee R': 'knee pad',
      'shin L': 'stand',
      'shin R': 'stand',
      'hand L': [
        ['floor', 0.43, 0.61],
        ['floor', 0.67, 0.78],
      ],
      'hand R': [
        ['floor', 0.43, 0.56],
        ['floor', 0.62, 0.78],
      ],
    },
    pose(t) {
      const part = (from: number, to: number) => smooth(clamp((t - from) / (to - from)))
      const lowering = clamp((t - 0.02) / 0.46)
      const lowered = mix(lowering, part(0.02, 0.48), 0.6)
      const thigh = 2 + 78 * lowered - 104 * part(0.5, 0.77) + 26 * part(0.79, 0.98)
      const p = 2 + 78 * lowered + 12 * part(0.52, 0.72) - 90 * part(0.77, 0.985)
      const back = part(0.6, 0.77) * (1 - part(0.79, 0.95)) // sitting back, the knees rest on their front edge
      const pel = add([0, kneeUp - 0.004 * back, 0], mul(lean(thigh), 0.43))
      const near = part(0.24, 0.42) * (1 - part(0.79, 0.93)) // from before the chest to the floor
      const step = (s: Side) => (s > 0 ? part(0.565, 0.615) : part(0.615, 0.665))
      return {
        pel,
        p,
        head: p * 0.92,
        grip: 'flat',
        palm: () => norm(add(mul(front(p), 1 - near), mul(down, near))),
        point: (s) => norm(add(mul(lean(p), 1 - near), [near, 0, -s * 0.12])),
        hand: (s, k) => {
          const onFloor: V = [mix(0.99, 0.6, step(s)), wristUp + 0.06 * sin(180 * step(s)), s * 0.25]
          return within(k.sh(s), at(k.B(0.22, 0.36, s * 0.2), onFloor, near))
        },
        elbow: (s) => add(mul(lean(p), -1), [0, 0.3 * near, s * 0.7]),
        leg: () => [mul(lean(thigh), -1), [-1, 0, 0]],
        flex: 47,
        gear: heelHold,
      }
    },
  },
  'sliding-leg-curl': {
    kind: 'rep',
    yaw: -16,
    main: ['hams'],
    help: ['glutes'],
    touch: { 'heel L': 'towel', 'heel R': 'towel', 'upper back': 'floor', head: 'floor', 'hand L': 'floor', 'hand R': 'floor' },
    pose(t) {
      const { lifted, foot, towel } = heelsSlide(t)
      return { ...lifted, ...armsBeside, foot: (s) => foot(s * 0.1), knee: (s) => [0.3, 1, s * 0.05], gear: () => [towel(0, 0.2)] }
    },
  },
  'single-leg-sliding-leg-curl': {
    kind: 'rep',
    yaw: 14,
    one: 1,
    main: ['hams'],
    help: ['glutes'],
    touch: { 'heel R': 'towel', 'upper back': 'floor', head: 'floor', 'hand L': 'floor', 'hand R': 'floor' },
    pose(t) {
      const { lifted, foot, towel } = heelsSlide(t)
      // the free leg keeps its direction in the room, its knee bent above the hips
      const thigh = lean(18)
      const shin = lean(100)
      return {
        ...lifted,
        ...armsBeside,
        foot: (s) => (s > 0 ? foot(0.09) : { ankle: sum(lifted.pel, [0, 0, -0.088], mul(thigh, size.thigh), mul(shin, size.shin)), point: 8 }),
        knee: (s) => (s > 0 ? [0.3, 1, 0.05] : [0.3, 1, 0]),
        gear: () => [towel(0.09, 0.11)],
      }
    },
  },
  'band-leg-curl': {
    kind: 'lift',
    yaw: -28,
    pitch: 18,
    main: ['hams'],
    help: [],
    touch: { hips: 'floor', belly: 'floor', 'thigh L': 'floor', 'thigh R': 'floor', 'shin L': 'band', 'shin R': 'band' },
    pose(t) {
      const bend = mix(16, 112, t)
      const from = (s: Side): V => [-1.18, 0.13, s * 0.17] // apart, so that the band passes the feet on both sides
      return {
        pel: [0, 0.108, 0],
        p: 87.5,
        bend: -5,
        head: 80,
        grip: 'flat',
        // the forehead near the hands, which lie one on each side of it
        palm: () => down,
        point: (s) => [1, 0, -s * 0.5],
        hand: (s) => [0.68, wristUp, s * 0.25],
        elbow: (s) => [-0.3, 0.1, s],
        leg: () => proneLegs(5.5, bend),
        flex: mix(14, 4, t),
        gear: (k) => {
          // round the back of both ankles, just above the heels
          const round = (s: Side): V[] => {
            const { o, X: shinFront, Y: shin } = k.F[`K${s}`]
            const q = (x: number, z: number) => sum(o, mul(shin, 0.385), mul(shinFront, x), [0, 0, s * z])
            return [q(-0.048, -0.02), q(-0.048, 0.02), q(-0.036, 0.043), q(-0.012, 0.055)]
          }
          return [
            ...sides.flatMap((s) => anchor(from(s), { away: [-1, 0, 0], height: 0.3 })),
            band([from(-1), ...round(-1).reverse(), ...round(1), from(1)], 1.05, { across: k.F.K1.Y, w: 0.017 }),
          ]
        },
      }
    },
  },
  'dumbbell-leg-curl': {
    kind: 'lift',
    yaw: -26,
    pitch: 16,
    main: ['hams'],
    help: [],
    touch: {
      hips: 'bench',
      chest: 'bench',
      'thigh L': 'bench',
      'thigh R': 'bench',
      'hand L': 'bench',
      'hand R': 'bench',
      'ball L': 'dumbbell',
      'ball R': 'dumbbell',
    },
    pose(t) {
      const top = 0.46
      const bend = mix(16, 98, t)
      return {
        pel: [0, top + 0.106, 0],
        p: 87.5,
        head: 82,
        grip: 'flat',
        // the hands hold the bench's edges beside the head, the fingers bent round under the pad
        palm: (s) => [0, 0, -s],
        point: () => [0.7, -0.72, 0],
        fingers: [88, 15, 5],
        hand: (s) => [0.76, top - 0.034, s * 0.164],
        elbow: (s) => [-0.2, 0.1, s],
        leg: (s) => proneLegs(5, bend, -s * 0.043),
        flex: 0,
        gear: (k) => {
          // the handle between the feet, one head of it on their soles
          const shin = k.F.K1.Y
          const sole = add(k.F.K1.o, mul(shin, 0.43 + ankleUp))
          const c = sum([sole[0], sole[1], 0], mul(shin, -0.063), mul(k.F.K1.X, 0.0615))
          return [...bench([0.23, 0, 0], { top, length: 1.32 }), ...dumbbell(c, shin, { kg: 8, size: 0.9 })]
        },
      }
    },
  },
  'standing-calf-raise': {
    kind: 'lift',
    rest: 1,
    yaw: -38,
    main: calves,
    help: [],
    touch: { 'ball L': 'step', 'ball R': 'step', 'shoulder L': 'lever', 'shoulder R': 'lever' },
    pose(t) {
      const { lift, p, pel } = onStep(t, stepTop)
      const padUnder = (t: number) => {
        const { pel, p } = onStep(t, stepTop)
        return pel[1] + 0.488 * cos(p) + 0.061
      }
      const tipOf = (t: number) => (Math.asin((padUnder(t) + 0.03 - calfLever.pivot[1]) / calfLever.long) * 180) / Math.PI
      const tip = tipOf(t)
      const held = (s: Side): V =>
        sum(calfLever.pivot, mul([-cos(tip), sin(tip), 0], calfLever.long - 0.2), mul([sin(tip), cos(tip), 0], 0.045), [0, 0, s * 0.155])
      return {
        pel,
        p,
        head: p,
        palm: (s) => [0, 0, -s],
        axis: () => [cos(tip), -sin(tip), 0],
        hand: held,
        elbow: (s) => [-0.1, -1, s * 0.35],
        foot: (s) => onBall(s, [0, stepTop, s * 0.1], lift, { out: 4 }),
        knee: () => X,
        gear: () => standingCalfMachine(tip, tipOf(0)),
      }
    },
  },
  'single-leg-calf-raise': {
    kind: 'lift',
    rest: 1,
    yaw: -38,
    one: 1,
    main: calves,
    help: [],
    touch: { 'ball R': 'step', 'hand L': 'wall' },
    pose(t) {
      const { lift, p, pel: middle } = onStep(t, stepTop, 0.083)
      const pel: V = [middle[0], middle[1], 0.005] // over the one foot
      return {
        pel,
        p,
        head: p,
        grip: 'flat',
        ...wallHand(pel, 0.5, 1.47, -0.2),
        // the free foot hangs behind the working leg
        foot: (s): Foot =>
          s > 0 ? onBall(s, [0, stepTop, 0.01], lift, { out: 3 }) : { ankle: sum(pel, [0, 0, -0.088], mul(lean(-14), -0.43), mul(lean(74), -0.43)), point: 30 },
        knee: () => X,
        gear: () => [...stepGear(), ...wall(0.5, -1, { height: 1.9, width: 0.9 })],
      }
    },
  },
  'seated-calf-raise': {
    kind: 'lift',
    rest: 1,
    yaw: -22,
    pitch: 14,
    main: calves,
    help: [],
    touch: { 'ball L': 'step', 'ball R': 'step', hips: 'machine', 'thigh L': 'lever', 'thigh R': 'lever' },
    pose(t) {
      const lift = mix(-18, 40, t)
      const pel: V = [0, 0.611, 0]
      const foot = (s: Side) => onBall(s, [0.535, 0.104, s * 0.11], lift, { out: 3 })
      const lever = seatedCalfLever(add(pel, [0, 0, size.hip]), foot(1).ankle)
      return {
        pel,
        p: 4,
        head: 4,
        palm: () => down,
        axis: () => Z,
        hand: (s) => sum(seatedPivot, mul(lever.along, seatedLong - 0.1), mul(lever.up, 0.09), [0, 0, s * 0.12]),
        elbow: (s) => [-0.5, -1, s * 0.5],
        foot,
        knee: (s) => [0.3, 1, s * 0.05],
        gear: () => seatedCalfMachine(lever),
      }
    },
  },
  'leg-press-calf-raise': {
    kind: 'lift',
    yaw: -24,
    pitch: 5,
    frame: { at: [0.36, 0.9, 0], size: 1.95 }, // near the feet and calves, which are what moves
    main: calves,
    help: [],
    held: 'the back rest',
    touch: { 'ball L': 'sled', 'ball R': 'sled', hips: 'machine', 'upper back': 'machine', head: 'machine' },
    pose(t) {
      const pel: V = [0, 0.44, 0]
      const { slope, face, back } = press
      const lift = mix(-16, 38, t)
      const edge = 0.075 // the balls of the feet, up the plate
      const footAt = (s: Side, out: number) =>
        onBall(s, sum(pel, mul(slope, out - 0.002), mul(face, edge), [0, 0, s * 0.11]), lift, { ahead: face, up: mul(slope, -1), out: 3 })
      // the knees keep their slight bend, so the sled goes only as far as the feet push it
      const out = solveFor(
        (out) => {
          const d = sub(footAt(1, out).ankle, pel)
          return Math.hypot(d[0], d[1]) - 0.852
        },
        0.7,
        1.05,
      )
      return {
        pel,
        p: back,
        head: back - 1,
        nod: -0.01,
        palm: (s) => [0, 0, -s],
        axis: () => front(back),
        hand: (s) => sum(pel, mul(lean(back), -0.075), mul(front(back), 0.075), [0, 0, s * 0.27]),
        elbow: (s) => [-0.6, -1, s * 0.8],
        foot: (s) => footAt(s, out),
        knee: (s) => [-1, 1, s * 0.05],
        gear: () => legPress(pel, out, edge - 0.035),
      }
    },
  },
  'dumbbell-calf-raise': {
    kind: 'lift',
    rest: 1,
    yaw: -38,
    main: calves,
    help: [],
    touch: { 'ball L': 'step', 'ball R': 'step' },
    pose(t) {
      const { lift, p, pel } = onStep(t, stepTop)
      return {
        pel,
        p,
        head: p,
        palm: (s) => [0, 0, -s],
        axis: () => X,
        hand: (s, k) => hang(k, s, k.sh(s)[0] + 0.015, s * 0.27, 0.618),
        elbow: (s) => [-1, 0, s * 0.3],
        foot: (s) => onBall(s, [0, stepTop, s * 0.1], lift, { out: 4 }),
        knee: () => X,
        gear: (k) => [...stepGear(), ...dumbbell(k.hands[0], X), ...dumbbell(k.hands[1], X)],
      }
    },
  },
  'bodyweight-calf-raise': {
    kind: 'lift',
    rest: 1,
    yaw: -38,
    main: calves,
    help: [],
    touch: { 'ball L': 'step', 'ball R': 'step', 'hand L': 'wall' },
    pose(t) {
      const { lift, p, pel } = onStep(t, stepTop)
      return {
        pel,
        p,
        head: p,
        grip: 'flat',
        ...wallHand(pel, 0.5, 1.47, -0.2),
        foot: (s) => onBall(s, [0, stepTop, s * 0.1], lift, { out: 4 }),
        knee: () => X,
        gear: () => [...stepGear(), ...wall(0.5, -1, { height: 1.9, width: 0.9 })],
      }
    },
  },
  'bent-knee-calf-raise': {
    kind: 'lift',
    rest: 1,
    yaw: -30,
    main: ['Soleus'],
    help: ['Gastrocnemius, outer head', 'Gastrocnemius, inner head'],
    touch: { 'ball L': 'floor', 'ball R': 'floor', 'heel L': [['floor', 0, 0]], 'heel R': [['floor', 0, 0]], 'hand L': 'wall', 'hand R': 'wall' },
    pose(t) {
      const heel = mix(0, 38, t)
      const ankle = plant(1, [0, 0, 0], { heel }).ankle
      const p = mix(10, 6, t)
      const pel = hipsOver([ankle[0], ankle[1], 0], mix(17.5, 16.5, t), 30)
      return {
        pel,
        p,
        head: 5,
        grip: 'flat',
        palm: () => X,
        point: () => [0, 1, 0],
        hand: (s) => [0.6 - wristUp, 1.27, s * 0.2],
        elbow: (s) => [-0.3, -1, s * 0.5],
        foot: (s) => plant(s, [0, 0, s * 0.11], { heel, out: 5 }),
        knee: (s) => [1, 0, s * 0.06],
        gear: () => wall(0.6, -1, { height: 1.7, width: 0.9 }),
      }
    },
  },
  'band-calf-press': {
    kind: 'lift',
    rest: 1,
    yaw: -14,
    pitch: 10,
    main: calves,
    help: [],
    touch: { hips: 'floor', 'heel L': 'floor', 'heel R': 'floor', 'ball L': 'band', 'ball R': 'band' },
    pose(t) {
      const flex = mix(-12, 42, t)
      return {
        pel: [0, 0.127, 0],
        p: -6,
        head: 0,
        palm: (s) => [0, 0, -s],
        axis: () => [0.12, 1, 0],
        hand: (s) => [0.2, 0.29, s * 0.2],
        elbow: (s) => [-1, -0.2, s * 0.45],
        // the heels stay on the floor, so the ankles rise a little as the toes point
        foot: (s) => ({ ankle: [0.848, 0.028 + 0.052 * cos(flex) + 0.04 * sin(Math.max(0, flex)), s * 0.09], point: flex }),
        knee: () => Y,
        gear: (k) => {
          const under = (s: Side, z: number): V => {
            const f = k.F[`A${s}`]
            return sum(f.o, k.shoe[s].ball, mul(f.Y, 0.0145), [0, 0, s * z])
          }
          const side = (s: Side): V[] => {
            const c = k.hands[s < 0 ? 0 : 1]
            const foot = k.F[`A${s}`]
            const corner = sum(foot.o, k.shoe[s].ball, mul(foot.Y, 0.002), [0, 0, s * 0.052])
            return [sum(c, [-0.006, -0.05, 0]), c, sum(c, [0.006, 0.046, 0]), corner, under(s, 0.036), under(s, -0.036)]
          }
          return [band([...side(-1), ...side(1).reverse()], 1.2, { across: k.F.A1.X, w: 0.02 })]
        },
      }
    },
  },
  'hip-abduction-machine': {
    kind: 'lift',
    rest: 1,
    yaw: 10,
    pitch: 22,
    main: ['Gluteus medius', 'Gluteus maximus', 'Tensor fasciae latae'],
    help: [],
    held: 'the seat',
    touch: { hips: 'machine', 'upper back': 'machine', 'thigh L': 'lever', 'thigh R': 'lever', 'ball L': 'lever', 'ball R': 'lever' },
    pose(t) {
      const open = mix(3, 36, t)
      return {
        pel: [0, abductionSeat + 0.113, 0],
        p: -8,
        head: 0,
        // the arms crossed on the chest, out of the way of the hips
        grip: 'flat',
        palm: (_s, k) => k.R(mul(front(-8), -1)),
        point: (s) => norm(add(mul(lean(-8), 0.45), [0, 0, -s])),
        hand: (s, k) => k.B(s > 0 ? 0.15 : 0.12, 0.36, 0),
        elbow: (s) => add(mul(lean(-8), -1), [0, 0, s * 0.6]),
        foot: (s) => {
          const along: V = [cos(open), 0, s * sin(open)]
          return plant(s, sum([0, 0.075, s * 0.088], mul(along, 0.43)), { ahead: along })
        },
        knee: (s) => [cos(open), 1, s * sin(open)],
        gear: (k) => abductionMachine(k, open, 3),
      }
    },
  },
}
