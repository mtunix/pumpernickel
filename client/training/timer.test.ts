import { clock, nextPhase, offersTimer, timerFor } from './timer.ts'

test("starts from the plan's reps", () => {
  expect(timerFor(undefined, '10 s, 3 min rest')).toEqual({ work: 10, reps: 1, restRep: 0, restSet: 180 })
  expect(timerFor(undefined, '~10 min, 10 s on / 20 s off')).toEqual({ work: 10, reps: 20, restRep: 20, restSet: 180 })
  expect(timerFor(undefined, '7 s on / 3 s off')).toEqual({ work: 7, reps: 6, restRep: 3, restSet: 180 })
  expect(timerFor(undefined, 'hold')).toEqual({ work: null, reps: 1, restRep: 0, restSet: 120 })
  expect(timerFor(undefined, '10 s, 2,5 min rest').restSet).toBe(150)
  expect(timerFor(undefined, '10 s, 1.33 min rest').restSet).toBe(80) // 79.8 s
  expect(timerFor(undefined, '10 s, 3 min Pause')).toEqual({ work: 10, reps: 1, restRep: 0, restSet: 180 }) // (the German starter plan's)
  expect(timerFor(undefined, '7 s on / 3 s off, 5 min Pause').reps).toBe(6)
  // Hangs in the minutes given, rounded, at least one
  expect(timerFor(undefined, '5 min, 7 s on / 3 s off').reps).toBe(30)
  expect(timerFor(undefined, '~10 min, 7 s on / 4 s off').reps).toBe(55) // 54.5
  expect(timerFor(undefined, '1 min, 90 s on / 90 s off').reps).toBe(1)
})

test('a saved timer wins over the plan', () => {
  const timer = { work: 12, reps: 1, restRep: 0, restSet: 240 }
  expect(timerFor({ timer }, '10 s, 3 min rest')).toBe(timer)
})

test('is offered for holds, saved timers and on/off plans', () => {
  expect(offersTimer({ measure: 'seconds', timer: null }, '')).toBe(true)
  expect(offersTimer({ measure: 'reps', timer: null }, '~10 min, 10 s on / 20 s off')).toBe(true)
  expect(offersTimer({ measure: 'reps', timer: { work: 5, reps: 1, restRep: 0, restSet: 60 } }, '')).toBe(true)
  expect(offersTimer({ measure: 'reps', timer: null }, '4–8')).toBe(false)
})

test('phases: ready, hangs with off between them, then the set rest, then a new set', () => {
  const repeaters = { work: 7, reps: 2, restRep: 3, restSet: 180 }
  expect(nextPhase(repeaters, 'ready', 1)).toEqual({ phase: 'hang', rep: 1, seconds: 7 })
  expect(nextPhase(repeaters, 'hang', 1)).toEqual({ phase: 'rest', rep: 1, seconds: 3 })
  expect(nextPhase(repeaters, 'rest', 1)).toEqual({ phase: 'hang', rep: 2, seconds: 7 })
  expect(nextPhase(repeaters, 'hang', 2)).toEqual({ phase: 'setRest', rep: 2, seconds: 180 })
  expect(nextPhase(repeaters, 'setRest', 2)).toEqual({ phase: 'hang', rep: 1, seconds: 7 })
})

test('clock: seconds under a minute, else m:ss', () => {
  expect(clock(7.2)).toBe('8')
  expect(clock(180)).toBe('3:00')
  expect(clock(59)).toBe('59')
  expect(clock(60)).toBe('1:00')
  expect(clock(65)).toBe('1:05')
  expect(clock(-1)).toBe('0')
})
