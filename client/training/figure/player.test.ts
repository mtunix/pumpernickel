// When the figure is where in its movement.
import { positionAt } from './player.ts'

/** Where it is every tenth of a second of one round. */
const round = (kind: Parameters<typeof positionAt>[0], seconds: number) => Array.from({ length: seconds * 10 + 1 }, (_, i) => positionAt(kind, seconds, i / 10))

test('a repetition goes to its turning point and back, rests a moment at both ends and starts again', () => {
  const at = round('rep', 4)
  expect(at[0]).toBe(0)
  expect(at[40]).toBe(0)
  expect(at.slice(0, 4)).toEqual([0, 0, 0, 0]) // 0.3 s of standing still
  expect(at.filter((t) => t === 1).length).toBeGreaterThanOrEqual(3)
  expect(positionAt('rep', 4, 4 + 1.1)).toBeCloseTo(positionAt('rep', 4, 1.1))
})

test('the way under load is the quick one, the way back the slow one', () => {
  const reached = (kind: 'rep' | 'lift') => round(kind, 4).findIndex((t) => t === 1)
  expect(reached('lift')).toBeLessThan(20) // a row: up in under 2 of 4 s
  expect(reached('rep')).toBeGreaterThan(20) // a squat: down in over 2
})

test('a loop goes on evenly from 0 to 1 and is at 0 again', () => {
  expect(positionAt('loop', 2, 0.5)).toBeCloseTo(0.25)
  expect(positionAt('loop', 2, 1.5)).toBeCloseTo(0.75)
  expect(positionAt('loop', 2, 2.5)).toBeCloseTo(0.25)
})

test('a hold breathes in and out, and a long way goes there and back', () => {
  expect(positionAt('hold', 5, 0)).toBeCloseTo(0)
  expect(positionAt('hold', 5, 2.5)).toBeCloseTo(1)
  expect(positionAt('hold', 5, 5)).toBeCloseTo(0)
  expect(positionAt('path', 16, 8)).toBe(1)
  expect(positionAt('path', 16, 4)).toBeGreaterThan(0.4)
  expect(positionAt('path', 16, 4)).toBeLessThan(0.6)
})

test('where the exercise asks for a pause, it rests longer at the turning point, in a round as long as before', () => {
  const still = (rest?: number) => Array.from({ length: 51 }, (_, i) => positionAt('rep', 5, i / 10, rest)).filter((t) => t === 1).length
  expect(still(1)).toBeGreaterThanOrEqual(9) // a second, in tenths
  expect(still()).toBeLessThan(5)
  expect(positionAt('rep', 5, 5, 1)).toBe(0)
})
