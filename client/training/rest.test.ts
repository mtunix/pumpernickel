import { longer, restFor, restLeft, startsRest } from './rest.ts'
import type { Track } from './types.ts'

describe('how long', () => {
  test("the exercise's own rest, else the one in the plan's reps, else 2 minutes", () => {
    expect(restFor({ restSeconds: 45 }, '10 s, 3 min rest')).toBe(45)
    expect(restFor({ restSeconds: null }, '10 s, 3 min rest')).toBe(180)
    expect(restFor(undefined, '5, 2,5 min rest')).toBe(150)
    expect(restFor({ restSeconds: null }, '4–8')).toBe(120)
    expect(restFor({}, '')).toBe(120) // a list saved on the phone before exercises had a rest
  })

  test("a plan's rest beyond what a rest may be is cut to it (5 s to 30 min)", () => {
    expect(restFor(undefined, '3 rounds, 45 min rest')).toBe(1800)
    expect(restFor(undefined, '8, 0 min rest')).toBe(5)
  })

  test('made longer, up to 30 minutes', () => {
    const rest = { exerciseId: 1, date: '2026-11-02', startedAt: 0, seconds: 120, usual: 120 }
    expect(longer(rest, 30)).toEqual({ ...rest, seconds: 150 })
    expect(longer({ ...rest, seconds: 1790 }, 30).seconds).toBe(1800)
  })
})

describe('which sets start it', () => {
  const today = '2026-11-02'
  const entry = (exerciseId: number, sets: string, setsDone = 0, skipped = false) => ({ exerciseId, sets, setsDone, skipped })
  const logged = (setsDone: number, byHangTimer = false, track: Track = 'amount') => ({ exerciseId: 1, setsDone, byHangTimer, track })
  const day = (...entries: ReturnType<typeof entry>[]) => ({ date: today, entries })

  test('a set with more to do after it: of this exercise or of another', () => {
    expect(startsRest(logged(1), day(entry(1, '4')), today)).toBe(true)
    expect(startsRest(logged(4), day(entry(1, '4', 3), entry(2, '3')), today)).toBe(true)
    expect(startsRest(logged(5), day(entry(1, '5–6', 4)), today)).toBe(true) // done, a sixth is offered
  })

  test('not on another date than today', () => {
    expect(startsRest(logged(1), day(entry(1, '4')), '2026-11-03')).toBe(false)
  })

  test('not for a set the hang timer logged', () => {
    expect(startsRest(logged(1, true), day(entry(1, '4')), today)).toBe(false)
  })

  test('not after a session, planned as 1 set', () => {
    expect(startsRest(logged(1), day(entry(1, '1'), entry(2, '3')), today)).toBe(false)
    expect(startsRest(logged(1), day(entry(1, '1–2'), entry(2, '3')), today)).toBe(true)
  })

  test('the last set left of an exercise swapped for is no session, unless that one was', () => {
    const instead = (sets: string) => ({ ...entry(1, sets), insteadOf: 3 })
    expect(startsRest(logged(1), day(entry(3, '4', 3, true), instead('1'), entry(2, '3')), today)).toBe(true)
    expect(startsRest(logged(1), day(entry(3, '1', 0, true), instead('1'), entry(2, '3')), today)).toBe(false)
  })

  test('not after a session logged as an extra: one without anything to note per set', () => {
    expect(startsRest(logged(1, false, 'sets'), day(entry(1, ''), entry(2, '3')), today)).toBe(false)
    expect(startsRest(logged(1, false, 'sets'), day(entry(1, '4')), today)).toBe(true) // planned: sets that are only counted
  })

  test('never after bouldering, however many sessions are planned: a set of it is a whole one', () => {
    for (const planned of ['', '1', '2', '1–2']) expect(startsRest(logged(1, false, 'climbs'), day(entry(1, planned), entry(2, '3')), today)).toBe(false)
  })

  test('not once nothing is left to do that day', () => {
    expect(startsRest(logged(4), day(entry(1, '4', 3)), today)).toBe(false)
    expect(startsRest(logged(4), day(entry(1, '4', 3), entry(2, '3', 3), entry(3, '3', 0, true)), today)).toBe(false) // done, skipped
  })

  test('any other extra has no planned sets: there may always be another', () => {
    expect(startsRest(logged(3), day(entry(1, '', 2)), today)).toBe(true)
    expect(startsRest(logged(4), day(entry(1, '4', 3), entry(2, '', 2)), today)).toBe(false) // left after 2 sets
  })
})

test('what is left goes by the wall clock; never more than the whole rest when the clock was moved back', () => {
  const rest = { startedAt: 1_000_000, seconds: 120 }
  expect(restLeft(rest, 1_000_000)).toBe(120)
  expect(restLeft(rest, 1_018_000)).toBe(102)
  expect(restLeft(rest, 1_120_000)).toBe(0)
  expect(restLeft(rest, 9_000_000)).toBe(0)
  expect(restLeft(rest, 0)).toBe(120)
})
