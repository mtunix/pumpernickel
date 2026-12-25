// The body's surface: what lies on the skin must not stand off it.
import { build } from './mesh.ts'
import { muscles } from './muscles.ts'
import { solve } from './skeleton.ts'
import type { Pose } from './types.ts'
import { type V, dot, sub } from './vec.ts'
import { plant } from './stance.ts'

const pose = (hand: Partial<Pose>): Pose => ({
  pel: [0, 0.927, 0],
  p: 0,
  head: 0,
  palm: (s) => [0, 0, -s],
  arm: (s) => [
    [0, -1, s * 0.2],
    [0.05, -1, s * 0.1],
  ],
  foot: (s) => plant(s, [0, 0, s * 0.1]),
  gear: () => [],
  ...hand,
})

test.each<[string, Partial<Pose>]>([
  ['open', { grip: 'flat', point: () => [0, -1, 0] }],
  ['half closed', { grip: 'tips', point: () => [0, -1, 0] }],
  ['a fist', { grip: 'bar', axis: () => [1, 0, 0] }],
])('the finger tendons lie on the back of the hand: %s', (_, hand) => {
  const { places, info, points } = build(pose(hand), true)
  const { o, X, Y, Z } = solve(pose(hand)).F.W1
  const tendons: V[] = []
  const skin: V[] = []
  for (let i = 0; i < points; i++) {
    const p = sub([places[i * 6], places[i * 6 + 1], places[i * 6 + 2]], o)
    const at: V = [-dot(p, X), dot(p, Y), dot(p, Z)] // (out of the back of the hand, towards the fingers, across)
    if (at[1] < 0.02 || at[1] > 0.075 || Math.abs(at[2]) > 0.05 || Math.abs(at[0]) > 0.05) continue
    const id = info![i * 8 + 2]
    if (!id) skin.push(at)
    else if (muscles[(id - 1) >> 1].name === 'Finger extensor tendons') tendons.push(at)
  }
  expect(tendons.length).toBeGreaterThan(100)
  const off = tendons.map((t) => t[0] - Math.max(...skin.filter((p) => Math.abs(p[1] - t[1]) < 0.01 && Math.abs(p[2] - t[2]) < 0.012).map((p) => p[0])))
  expect(Math.max(...off)).toBeLessThan(0.003)
})

test.each<[string, Partial<Pose>]>([
  ['standing', {}],
  [
    'deep and wide, as at the start of a sumo deadlift',
    { pel: [-0.2, 0.62, 0], p: 50, foot: (s) => plant(s, [0, 0, s * 0.4], { out: 42 }), knee: (s) => [0.62, 0.1, s * 0.8] },
  ],
])('the buttock muscles go round the hip, not through it: %s', (_, change) => {
  const wide = pose({ grip: 'flat', ...change })
  const { places, info, points } = build(wide, true)
  const { o, X, Y, Z } = solve(wide).F.G1
  const hip = [0, 1, 2].map((i) => o[i] - 0.036 * X[i] + 0.004 * Y[i] - 0.008 * Z[i]) as V
  const through: number[] = []
  for (let i = 0; i < points; i++) {
    const id = info![i * 8 + 2]
    if (!id || id % 2 || !['Gluteus maximus', 'Gluteus medius'].includes(muscles[(id - 1) >> 1].name)) continue
    const p = sub([places[i * 6], places[i * 6 + 1], places[i * 6 + 2]], hip)
    if (Math.sqrt(dot(p, p)) < 0.055) through.push(i) // (its ball has a radius of 0.066)
  }
  expect(through).toHaveLength(0)
})
