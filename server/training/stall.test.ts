// The stall of the Training day (GET /api/days/:date) at trainingDay's interface: which sessions it goes by, and their
// efforts. The rule itself is shared/training/stall.test.ts.
import type { EntityManager } from '@mikro-orm/core'
import { firstUserEm, testDatabase } from '../testing/test-databases.ts'
import { addDays } from '../../shared/dates.ts'
import { putWeighIn, saveProfile } from '../body/index.ts'
import { DayEffort, Exercise, Plan, PlanEntry, SkippedExercise } from './entities.ts'
import { trainingDay } from './day.ts'
import { noteSet, setSetsDone } from './log.ts'
import { addHoliday, keepApart } from './plan.ts'

const dips = 1

/** Dips (1), logged with kg; the usual plan from 5 October 2026 (Monday). */
async function withDips(own = 0) {
  const em = await firstUserEm((await testDatabase()).orm)
  await em.nativeUpdate(Plan, { id: 1 }, { startsOn: '2026-10-05' })
  await em.insert(Exercise, { name: 'Dips', track: 'weighted', ownEffort: own })
  return em
}

/** One set of dips on a date. */
async function log(em: EntityManager, date: string, reps: number, weightKg: number) {
  await setSetsDone(em, date, dips, 1)
  await noteSet(em, date, dips, 1, { reps, weightKg })
}

/** Dips on a date (an extra, unless logged there already). */
async function dipsOn(em: EntityManager, date: string) {
  const day = async () => (await trainingDay(em, date)).entries.find((entry) => entry.exerciseId === dips)
  if (!(await day())) await setSetsDone(em, date, dips, 0)
  return (await day())!
}

const stallOn = async (em: EntityManager, date: string) => (await dipsOn(em, date)).stall

const mondays = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, 7 * i))

test('goes by the sessions before the date: one logged on it changes nothing, later ones neither', async () => {
  const em = await withDips()
  for (const date of mondays('2026-10-05', 5)) await log(em, date, 8, 20) // up to 2 November
  const stall = { sessions: 4, since: '2026-10-05', hard: false, holding: false }
  expect(await stallOn(em, '2026-11-09')).toEqual(stall)
  await log(em, '2026-11-09', 10, 22.5)
  expect(await stallOn(em, '2026-11-09')).toEqual(stall)
  expect(await stallOn(em, '2026-11-02')).toBeNull() // the fifth session's own day: 3 without progress before it
  expect(await stallOn(em, '2026-11-16')).toBeNull() // after the progress
})

test('holding by the goal on the date: to lose weight then, and nothing lost', async () => {
  const em = await withDips()
  for (const date of mondays('2026-10-05', 6)) await log(em, date, 8, 20) // up to 9 November
  const profile = { sex: 'male', birthDate: '1990-01-01', heightCm: 180 }
  expect(await stallOn(em, '2026-11-10')).toMatchObject({ holding: false }) // no goal yet
  await saveProfile(em, { ...profile, validFrom: '2026-10-01', goal: 'gain' })
  await saveProfile(em, { ...profile, validFrom: '2026-11-10', goal: 'cut' })
  await saveProfile(em, { ...profile, validFrom: '2026-11-16', goal: 'maintain' })
  expect(await stallOn(em, '2026-11-09')).toMatchObject({ holding: false }) // before it
  expect(await stallOn(em, '2026-11-10')).toMatchObject({ holding: true })
  expect(await stallOn(em, '2026-11-16')).toMatchObject({ holding: false }) // over
  await log(em, '2026-11-11', 7, 20)
  expect(await stallOn(em, '2026-11-12')).toMatchObject({ sessions: 6, holding: false }) // a rep lost
})

test.each([
  ['of the rest of the day', 0, 0],
  ['of its own', 1, dips],
])('hard by the effort %s', async (_, own, exerciseId) => {
  const em = await withDips(own)
  const dates = mondays('2026-10-05', 5)
  for (const date of dates) await log(em, date, 8, 20)
  for (const date of dates.slice(1, 3)) await em.insert(DayEffort, { date, exerciseId, rpe: 9 })
  for (const date of dates.slice(3)) await em.insert(DayEffort, { date, exerciseId: dips - exerciseId, rpe: 10 }) // the other kind's
  expect(await stallOn(em, '2026-11-09')).toMatchObject({ hard: true })
  await em.nativeDelete(DayEffort, { date: dates[1], exerciseId })
  expect(await stallOn(em, '2026-11-09')).toMatchObject({ hard: false })
})

test('one cut short, as the exercise was skipped after its first sets, is no session without progress', async () => {
  const em = await withDips()
  const dates = mondays('2026-10-05', 5)
  for (const date of dates) await log(em, date, 8, 20)
  await em.insert(SkippedExercise, { date: dates[4], exerciseId: dips })
  expect(await stallOn(em, '2026-11-09')).toBeNull()
  await log(em, '2026-11-09', 8, 20)
  expect(await stallOn(em, '2026-11-16')).toMatchObject({ sessions: 4 })
})

test('sessions kept apart on a holiday are a run of their own', async () => {
  const em = await withDips()
  for (const date of mondays('2026-10-05', 4)) await log(em, date, 8, 20) // up to 26 October: 3 without progress
  await addHoliday(em, { startsOn: '2026-10-27', endsOn: '2026-11-08', note: '' }) // 2
  await keepApart(em, 2, dips, true)
  const away = ['2026-10-27', '2026-10-29', '2026-10-31', '2026-11-02', '2026-11-04']
  for (const date of away) await log(em, date, 12, 0)
  expect(await stallOn(em, '2026-11-06')).toEqual({ sessions: 4, since: '2026-10-27', hard: false, holding: false })
  expect(await stallOn(em, '2026-11-09')).toBeNull() // back home: the holiday's count as none here
  await log(em, '2026-11-09', 8, 20)
  expect(await stallOn(em, '2026-11-10')).toEqual({ sessions: 4, since: '2026-10-05', hard: false, holding: false })
  await keepApart(em, 2, dips, false) // as usual sessions, the holiday's at 0 kg were lighter ones
  expect(await stallOn(em, '2026-11-10')).toBeNull()
})

test('kg added to body weight: a session counts with the body weight of its date', async () => {
  const em = await withDips()
  for (const [i, date] of mondays('2026-10-05', 5).entries()) await log(em, date, 8, i < 3 ? 20 : 15.5)
  await putWeighIn(em, '2026-10-05', 80)
  expect(await stallOn(em, '2026-11-09')).toBeNull() // 22 % less than 20 kg
  await em.nativeUpdate(Exercise, { id: dips }, { bodyweight: 1 })
  expect(await stallOn(em, '2026-11-09')).toMatchObject({ sessions: 4 }) // 4.5 % less than 100 kg
  await putWeighIn(em, '2026-10-26', 65)
  expect(await stallOn(em, '2026-11-09')).toBeNull() // 5.3 % less than 85 kg
})

describe('the advice of a stall, by the reps planned', () => {
  /** Dips on Mondays, planned with these reps, stalled at 40 kg with these: 5 hard sessions up to 2 November. */
  async function stalledDips(planned: string, reps: number[]) {
    const em = await withDips()
    await plan(em, 1, planned)
    for (const date of mondays('2026-10-05', 5)) {
      await setSetsDone(em, date, dips, reps.length)
      for (const [i, n] of reps.entries()) await noteSet(em, date, dips, i + 1, { reps: n, weightKg: 40 })
      await em.insert(DayEffort, { date, exerciseId: 0, rpe: 9 })
    }
    return em
  }
  const plan = (em: EntityManager, planId: number, reps: string, weekday = 1) =>
    em.insert(PlanEntry, { planId, weekday, exerciseId: dips, position: 0, sets: '3', reps, notes: '', optional: 0 })
  /** Another usual plan from Monday 9 November on. */
  const newPlan = async (em: EntityManager) => Number(await em.insert(Plan, { startsOn: '2026-11-09', note: '' }))

  test.each([
    ['5–8', [8, 8, 8]],
    ['5', [4, 4, 4]],
    ['5', [6, 5, 5]],
    ['5–8', [4, 4, 3]],
  ])('planned %s, stalled at %j: a lighter week, to stay in it, then back', async (planned, reps) => {
    const em = await stalledDips(planned, reps)
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ stall: { sessions: 4, hard: true }, lighterWeek: null })
    await log(em, '2026-11-06', 5, 35) // a Friday, on which they aren't planned
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ stall: null, lighterWeek: { kg: 35, over: false } })
    expect(await dipsOn(em, '2026-11-16')).toMatchObject({ stall: null, lighterWeek: { kg: 40, over: true } })
  })

  test('none from sessions planned with other reps', async () => {
    const em = await stalledDips('5–8', [5, 5, 5])
    await plan(em, await newPlan(em), '12–15')
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ stall: null, lighterWeek: null })
    await log(em, '2026-11-06', 5, 35)
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ lighterWeek: null })
    expect(await dipsOn(em, '2026-11-16')).toMatchObject({ lighterWeek: null })
  })

  test('of a plan with other reps on another weekday, only on the one it is from', async () => {
    const em = await stalledDips('5–8', [5, 5, 5])
    await plan(em, 1, '12–15', 4)
    expect(await dipsOn(em, '2026-11-05')).toMatchObject({ stall: null }) // a Thursday
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ stall: { sessions: 4 } })
  })

  test('a new plan with the same reps, however written, changes nothing', async () => {
    const em = await stalledDips('5–8', [5, 5, 5])
    await plan(em, await newPlan(em), '5-8, slowly')
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ stall: { sessions: 4 } })
  })

  test('on a holiday with a plan of its own too', async () => {
    const em = await stalledDips('5–8', [5, 5, 5])
    const holiday = await addHoliday(em, { startsOn: '2026-11-08', endsOn: '2026-11-10', note: '' }) // a copy of the usual plan
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ stall: { sessions: 4 } })
    await em.nativeUpdate(PlanEntry, { planId: (holiday as { id: number }).id }, { reps: '12–15' })
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ stall: null })
    expect(await dipsOn(em, '2026-11-16')).toMatchObject({ stall: { sessions: 4 } })
  })

  test('a session on another weekday goes by the reps the plan has then; not in it, nothing changed', async () => {
    const em = await stalledDips('5–8', [5, 5, 5])
    await em.nativeUpdate(PlanEntry, { planId: 1 }, { weekday: 3 }) // trained on Mondays, planned on Wednesdays
    const next = await newPlan(em)
    await plan(em, next, '12–15')
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ stall: null })
    expect(await dipsOn(em, '2026-11-10')).toMatchObject({ stall: { sessions: 4 } }) // an extra: no reps to compare with
    await em.nativeDelete(PlanEntry, { planId: 1 })
    expect(await dipsOn(em, '2026-11-09')).toMatchObject({ stall: { sessions: 4 } })
  })
})
