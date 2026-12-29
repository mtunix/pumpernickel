// What the check of the figures finds (`npm run figures:check` runs it over every exercise): one figure that stands, and
// what is wrong with it once something is changed.
import { check } from './check.ts'
import { band, barbell, box } from './gear.ts'
import { plant } from './stance.ts'
import type { Move, Pose, Side } from './types.ts'
import { type V, add, cos, sin } from './vec.ts'

/** Standing upright, arms hanging: nothing wrong. */
const standing: Pose = {
  pel: [0, 0.927, 0],
  p: 0,
  head: 0,
  grip: 'flat',
  palm: (s) => [0, 0, -s],
  point: () => [0, -1, 0],
  arm: (s) => [
    [0, -1, s * 0.2],
    [0.05, -1, s * 0.1],
  ],
  foot: (s) => plant(s, [0, 0, s * 0.1]),
  gear: () => [],
}
/** What the check says of it with this changed, at its start and its end. */
const problems = (pose: Partial<Pose> | ((t: number) => Partial<Pose>) = {}, move: Partial<Move> = {}) =>
  check(
    {
      kind: 'rep',
      yaw: 90,
      main: [],
      help: [],
      touch: { 'heel L': 'floor', 'heel R': 'floor' },
      pose: (t) => ({ ...standing, ...(typeof pose === 'function' ? pose(t) : pose) }),
      ...move,
    },
    { steps: 1 },
  ).problems

/** The right foot 40 cm ahead in the air, the hips half way there. */
const stepping: Partial<Pose> = { pel: [0.22, 0.86, 0], foot: (s) => plant(s, s > 0 ? [0.45, 0.08, 0.1] : [0, 0, -0.1]) }

test('a figure that stands has nothing wrong', () => {
  expect(problems()).toEqual([])
})

test('feet that should be on the floor and hover, or sink into it', () => {
  expect(problems({ pel: [0, 0.947, 0], foot: (s) => plant(s, [0, 0.02, s * 0.1]) })).toContainEqual(
    expect.stringMatching(/^heel L should touch the floor but is 2\.\d cm away/),
  )
  expect(problems({ pel: [0, 0.897, 0], foot: (s) => plant(s, [0, -0.03, s * 0.1]) })).toContainEqual(
    expect.stringMatching(/^heel L goes 2\.\d cm into the floor/),
  )
})

test('equipment through the body', () => {
  expect(problems({ gear: () => [box('bench', [0, 0.3, 0.1], [0.1, 0.05, 0.1], 'pad')] })).toContainEqual(expect.stringMatching(/^shin R .* into the bench/))
})

test('a band that is slack at one end of the way', () => {
  const pulled = (t: number): Partial<Pose> => ({
    gear: () => [
      band(
        [
          [0.5, 1, 0],
          [0.5, 1, 0.3 + t * 0.3],
        ],
        0.4,
      ),
    ],
  })
  expect(problems(pulled)).toContainEqual(expect.stringMatching(/^the band is slack .*@0$/))
})

test('weight that is over nothing; but during a step it may be between the feet', () => {
  const touch: Move['touch'] = { 'heel L': 'floor' }
  expect(problems(stepping, { touch })).toContainEqual(expect.stringMatching(/^would fall/))
  expect(problems(stepping, { touch, steps: [[0, 1]] })).not.toContainEqual(expect.stringMatching(/^would fall/))
  // but not ahead of both
  const toppling: Partial<Pose> = { pel: [0, 0.9, 0], p: 80, head: 60, foot: (s) => plant(s, [0, s > 0 ? 0.08 : 0, s * 0.1]) }
  expect(problems(toppling, { touch, steps: [[0, 1]] })).toContainEqual(expect.stringMatching(/^would fall/))
})

test('a barbell in the hands is nothing to stand on', () => {
  // leaning ahead from the ankles, hands on a bar half a metre ahead of the feet
  const leaning: Partial<Pose> = {
    pel: [0.2, 0.9, 0],
    p: 25,
    grip: 'bar',
    palm: () => [-1, 0, 0],
    axis: () => [0, 0, 1],
    arm: undefined,
    hand: (s) => [0.55, 0.8, s * 0.25],
    elbow: (s) => [-0.3, -0.3, s],
    gear: () => barbell([0.55, 0.8, 0]),
  }
  expect(problems(leaning)).toContainEqual(expect.stringMatching(/^would fall/))
})

test('a band through a foot is found, and one past it is not', () => {
  const past = (z: number) =>
    problems({
      gear: () => [
        band(
          [
            [0.45, 0.04, z],
            [-0.35, 0.04, z],
          ],
          0.5,
        ),
      ],
    })
  expect(past(0.1)).toContainEqual(expect.stringMatching(/^the band runs [\d.]+ cm deep through the (heel|ball|toes) R/))
  expect(past(0.2)).toEqual([])
})

test('a pose that is not a number is named, not crashed on', () => {
  expect(
    problems({
      pel: [0, Number.NaN, 0],
      gear: () => [
        band(
          [
            [0.45, 0.04, 0.2],
            [-0.35, 0.04, 0.2],
          ],
          0.5,
        ),
      ],
    }),
  ).toEqual([expect.stringMatching(/^not a number .* @0$/)])
})

test('a body that rolls over on its own swing may be off its balance then, by a hand’s breadth at most', () => {
  const leaning = (x: number): Partial<Pose> => ({ pel: [x, 0.8, 0] })
  const falls = expect.stringMatching(/^would fall/)
  expect(problems(leaning(0.3))).toContainEqual(falls)
  expect(problems(leaning(0.3), { swing: [[0, 1]] })).not.toContainEqual(falls)
  expect(problems(leaning(0.3), { swing: [[0.2, 0.8]] })).toContainEqual(falls) // (looked at only at 0 and 1)
  expect(problems(leaning(0.4), { swing: [[0, 1]] })).toContainEqual(falls)
})

/** Both arms straight and so many degrees back from hanging, the elbows out to the sides. */
const armsBack = (degrees: number, move: Partial<Move> = {}) => {
  const way: V = [-sin(degrees), -cos(degrees), 0]
  return problems({ arm: (s) => [add(way, [0, 0, s * 0.1]), way], elbow: (s) => [0, 0, s], palm: () => [0, 1, 0], point: () => way }, move)
}

test('arms farther behind the body than they go by themselves, but where its weight stretches the shoulders', () => {
  const tooFar = expect.stringMatching(/^arm behind /)
  expect(armsBack(55)).not.toContainEqual(tooFar)
  expect(armsBack(75)).toContainEqual(tooFar)
  expect(armsBack(75, { stretched: true })).not.toContainEqual(tooFar)
  expect(armsBack(88, { stretched: true })).toContainEqual(tooFar)
})

test('arms that point up behind the body have gone past straight back', () => {
  expect(armsBack(105, { stretched: true })).toContainEqual(expect.stringMatching(/^arm behind L at 10\d°/))
})

test('an arm overhead: its elbow points out or ahead, not back', () => {
  /** Both arms straight up, or so many degrees behind that, the elbows pointing the same way. */
  const armsUp = (elbow: (s: Side) => V, behind = 0) => {
    const way: V = [-sin(behind), cos(behind), 0]
    return problems({ arm: () => [way, way], elbow, palm: () => [1, 0, 0], point: () => way })
  }
  const twisted = expect.stringMatching(/^upper arm turn /)
  expect(armsUp((s) => [0, 0, s])).not.toContainEqual(twisted)
  expect(armsUp(() => [1, 0, 0])).not.toContainEqual(twisted)
  expect(armsUp(() => [1, 0, 0], 40)).not.toContainEqual(twisted) // (as in a bridge)
  expect(armsUp(() => [-1, 0, 0])).toContainEqual(twisted)
  expect(armsUp((s) => [0, 0, -s])).toContainEqual(twisted) // in, towards the head
})

test('a body that jerks as it is played', () => {
  const sinking = (way: (t: number) => number) => problems((t) => ({ pel: [0, 0.915 - 0.06 * way(t), 0] }))
  const jerks = expect.stringMatching(/^the .* jerks by \d\.\d m\/s /)
  expect(sinking((t) => t)).not.toContainEqual(jerks)
  expect(sinking((t) => (t < 0.5 ? 0 : 1))).toContainEqual(jerks)
})
