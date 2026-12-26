// How a movement is spread over its time.
import { along, paceOf } from './pace.ts'
import { plant } from './stance.ts'
import type { Move } from './types.ts'

/** Stands, and puts the right foot 60 cm ahead while t goes from 0.4 to 0.5; the hips follow slowly all through. */
const step: Move = {
  kind: 'rep',
  yaw: 0,
  main: [],
  help: [],
  touch: {},
  pose: (t) => ({
    pel: [0.2 * t, 0.86, 0],
    p: 0,
    head: 0,
    grip: 'flat',
    palm: (s) => [0, 0, -s],
    arm: () => [
      [0, -1, 0],
      [0.05, -1, 0],
    ],
    foot: (s) => plant(s, [s > 0 ? 0.6 * Math.min(1, Math.max(0, (t - 0.4) / 0.1)) : 0, 0, s * 0.1]),
    gear: () => [],
  }),
}

test('what goes far in a short stretch of t gets the time its way takes', () => {
  const { times, way } = paceOf(step)
  const share = along(times, way, 0.5) - along(times, way, 0.4)
  expect(share).toBeGreaterThan(0.45) // of the round, not a tenth
  expect(share).toBeLessThan(0.8) // and the rest keeps some
  expect([way[0], way.at(-1)]).toEqual([0, 1])
  for (let i = 1; i < way.length; i++) expect(way[i]).toBeGreaterThan(way[i - 1])
})

test('there and back again between t and the way', () => {
  const { times, way } = paceOf(step)
  for (const t of [0, 0.1, 0.44, 0.7, 1]) expect(along(way, times, along(times, way, t))).toBeCloseTo(t)
})
