// A week of training in short (trainingReview), as Monday's check-in shows it: what it counts on a worked week, and the
// weeks with a holiday, a new plan or nothing in them. What a stall is: shared/training/stall.test.ts.
import type { EntityManager } from '@mikro-orm/core'
import { firstUserEm, testDatabase } from '../testing/test-databases.ts'
import { putWeighIn } from '../body/index.ts'
import { Band, Exercise, ExerciseGroup, Milestone, MuscleGroup, Plan, PlanEntry, SettingChange, SkippedExercise } from './entities.ts'
import { noteSet, setSetsDone } from './log.ts'
import { addHoliday, keepApart } from './plan.ts'
import { trainingReview } from './review.ts'
import { swapIn } from './swaps.ts'

const [dips, squats, pistols] = [1, 2, 3]
const entry = { planId: 1, sets: '4', reps: '5–10', notes: '', optional: 0 }

/**
 * The usual plan 1 from 2 November: dips and squats on Mondays, dips on Wednesdays, squats on Fridays, 4 sets each, and
 * optional pistols (3 sets) on Sundays.
 */
async function planned() {
  const em = await firstUserEm((await testDatabase()).orm)
  for (const name of ['Chest', 'Legs']) await em.insert(MuscleGroup, { name })
  for (const name of ['Dips', 'Squats']) await em.insert(Exercise, { name, track: 'weighted' })
  await em.insert(Exercise, { name: 'Pistols', track: 'amount' })
  for (const [exerciseId, groupId] of [
    [dips, 1],
    [squats, 2],
    [pistols, 2],
  ])
    await em.insert(ExerciseGroup, { exerciseId, groupId })
  await em.nativeUpdate(Plan, { id: 1 }, { startsOn: '2026-11-02' })
  await em.insertMany(PlanEntry, [
    { ...entry, weekday: 1, exerciseId: dips },
    { ...entry, weekday: 1, exerciseId: squats },
    { ...entry, weekday: 3, exerciseId: dips },
    { ...entry, weekday: 5, exerciseId: squats },
    { ...entry, weekday: 7, exerciseId: pistols, sets: '3', optional: 1 },
  ])
  return em
}

/** So many sets done of an exercise, the first one noted. */
async function log(em: EntityManager, date: string, exerciseId: number, setsDone: number, reps: number, weightKg: number | null = null) {
  await setSetsDone(em, date, exerciseId, setsDone)
  await noteSet(em, date, exerciseId, 1, { reps, weightKg })
}

/** The week of 14 to 20 December. */
const lastWeek = (em: EntityManager) => trainingReview(em, '2026-12-14', '2026-12-20')

/** The five Mondays before it. */
const mondaysBefore = ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']

/** 5 squats at 60 kg on each of them. */
async function squatsBefore(em: EntityManager) {
  for (const date of mondaysBefore) await log(em, date, squats, 4, 5, 60)
}

/** The first set of an exercise on a date, with what else is noted of it. */
async function logSet(em: EntityManager, date: string, exerciseId: number, values: Parameters<typeof noteSet>[4]) {
  await setSetsDone(em, date, exerciseId, 1)
  expect(await noteSet(em, date, exerciseId, 1, values)).toBeNull()
}

/** Red (1, 7–16 kg) and blue (2, 11–23 kg), and dips logged with bands. */
async function withBands(em: EntityManager) {
  await em.insertMany(Band, [
    { name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1 },
    { name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 1 },
  ])
  await em.nativeUpdate(Exercise, { id: dips }, { track: 'bands' })
}

/** Pistols with a box, the lower the harder, at 40 cm from November on and at this height in the week. */
async function withBox(em: EntityManager, height: number) {
  await em.nativeUpdate(Exercise, { id: pistols }, { setting: JSON.stringify({ name: 'Box', unit: 'cm', harder: 'less' }) })
  await em.insertMany(SettingChange, [
    { exerciseId: pistols, date: '2026-11-01', value: 40 },
    { exerciseId: pistols, date: '2026-12-14', value: height },
  ])
}

test('a worked week', async () => {
  const em = await planned()
  await squatsBefore(em)
  await log(em, '2026-12-07', dips, 4, 8, 20)
  await log(em, '2026-12-14', dips, 3, 10, 22.5) // of 4; Wednesday's 4 were missed
  await log(em, '2026-12-14', squats, 4, 5, 60)
  await em.insert(SkippedExercise, { date: '2026-12-18', exerciseId: squats }) // Friday left out on purpose
  await log(em, '2026-12-20', pistols, 3, 5) // the first pistols ever: no new best
  await log(em, '2026-12-21', dips, 4, 12, 30) // the Monday after: not of the week
  expect(await lastWeek(em)).toEqual({
    days: { done: 2, planned: 3 }, // Monday and Sunday, of Monday, Wednesday and Sunday (optional, but done)
    groups: [
      { id: 1, name: 'Chest', setsDone: 3, setsPlanned: 5 },
      { id: 2, name: 'Legs', setsDone: 7, setsPlanned: 0 },
    ],
    bests: [{ exerciseId: dips, name: 'Dips', reps: 10, weightKg: 22.5, easierReps: null, timedReps: null, bands: null, setting: null }],
    stalled: [{ exerciseId: squats, name: 'Squats', sessions: 5, since: '2026-11-09' }],
    weaker: false,
  })
})

test('a new best typed as a milestone counts too', async () => {
  const em = await planned()
  await log(em, '2026-12-07', dips, 4, 8, 20)
  await em.insert(Milestone, { date: '2026-12-16', exerciseId: dips, reps: 1, weightKg: 45, note: '' })
  expect((await lastWeek(em))!.bests).toMatchObject([{ name: 'Dips', reps: 1, weightKg: 45 }])
})

test('a record from before the week is no new best, nor one after it', async () => {
  const em = await planned()
  await log(em, '2026-12-02', dips, 4, 8, 20)
  await log(em, '2026-12-07', dips, 4, 10, 20)
  await log(em, '2026-12-14', dips, 4, 10, 20)
  await log(em, '2026-12-21', dips, 4, 12, 20)
  expect((await lastWeek(em))!.bests).toEqual([])
})

test('new bests by a harder setting and by stronger bands', async () => {
  const em = await planned()
  await withBox(em, 35)
  await log(em, '2026-12-13', pistols, 3, 5)
  await log(em, '2026-12-20', pistols, 3, 4)
  await withBands(em)
  await logSet(em, '2026-12-07', dips, { reps: 8, bands: [1] })
  await logSet(em, '2026-12-14', dips, { reps: 6, bands: [2] })
  expect((await lastWeek(em))!.bests).toMatchObject([
    { name: 'Dips', reps: 6, bands: [2] },
    { name: 'Pistols', reps: 4, setting: 35 },
  ])
})

test('an exercise that only counts its sets has no new best, stall or weaker week', async () => {
  const em = await planned()
  await squatsBefore(em)
  await log(em, '2026-12-14', squats, 4, 4, 60)
  await log(em, '2026-12-07', dips, 4, 8, 20)
  await log(em, '2026-12-16', dips, 4, 9, 20)
  await em.nativeUpdate(Exercise, { id: { $in: [dips, squats] } }, { track: 'sets' })
  expect(await lastWeek(em)).toMatchObject({ days: { done: 2, planned: 3 }, bests: [], stalled: [], weaker: false })
})

describe('no progress', () => {
  const stalled = async (em: EntityManager) => (await lastWeek(em))!.stalled

  test('with bands: a stronger one is progress', async () => {
    const em = await planned()
    await withBands(em)
    for (const date of mondaysBefore) await logSet(em, date, dips, { reps: 8, bands: [1] })
    await logSet(em, '2026-12-14', dips, { reps: 8, bands: [1] })
    expect(await stalled(em)).toMatchObject([{ name: 'Dips', sessions: 5 }])
    await noteSet(em, '2026-12-14', dips, 1, { reps: 8, bands: [2] })
    expect(await stalled(em)).toEqual([])
  })

  test('only of what the Training page has a next step for: planned that week, with a number of reps', async () => {
    const em = await planned()
    await squatsBefore(em)
    await log(em, '2026-12-14', squats, 4, 5, 60)
    expect(await stalled(em)).toMatchObject([{ name: 'Squats', sessions: 5 }])
    await em.nativeUpdate(PlanEntry, { exerciseId: squats, weekday: 1 }, { reps: '~10 min' })
    expect(await stalled(em)).toHaveLength(1) // Friday's still has one
    await em.nativeUpdate(PlanEntry, { exerciseId: squats }, { reps: 'hold' })
    expect(await stalled(em)).toEqual([])
    await em.nativeDelete(PlanEntry, { exerciseId: squats })
    expect(await stalled(em)).toEqual([])
  })

  test('done as usual and kept apart on a holiday: the longer of the two', async () => {
    const em = await planned()
    await addHoliday(em, { startsOn: '2026-11-23', endsOn: '2026-12-04', note: '' }) // 2
    await addHoliday(em, { startsOn: '2026-12-14', endsOn: '2026-12-16', note: '' }) // 3
    for (const holiday of [2, 3]) for (const id of [dips, squats]) await keepApart(em, holiday, id, true)
    const usual = ['2026-11-12', '2026-11-16', '2026-11-19', '2026-12-07', '2026-12-18']
    const apart = ['2026-11-24', '2026-11-26', '2026-11-28', '2026-11-30', '2026-12-14']
    for (const date of ['2026-11-09', ...usual, ...apart]) await log(em, date, dips, 4, 8, 20)
    for (const date of [...usual, '2026-11-23', ...apart]) await log(em, date, squats, 4, 5, 60)
    expect(await stalled(em)).toMatchObject([
      { name: 'Dips', sessions: 5, since: '2026-11-09' }, // as usual
      { name: 'Squats', sessions: 5, since: '2026-11-23' }, // kept apart
    ])
  })

  test('not of a run that ended before the week', async () => {
    const em = await planned()
    await addHoliday(em, { startsOn: '2026-11-23', endsOn: '2026-12-06', note: '' }) // 2
    await keepApart(em, 2, dips, true)
    for (const date of ['2026-11-24', '2026-11-26', '2026-11-28', '2026-11-30', '2026-12-03']) await log(em, date, dips, 4, 12, 0)
    await log(em, '2026-12-14', dips, 4, 8, 20)
    expect(await stalled(em)).toEqual([])
  })
})

describe('weaker: a best set below that of the four weeks before', () => {
  test('last week’s best, not every set; what is longer ago than four weeks does not count', async () => {
    const em = await planned()
    await log(em, '2026-11-15', squats, 4, 5, 62) // 29 days before the week
    await log(em, '2026-11-16', squats, 4, 5, 60)
    await log(em, '2026-12-14', squats, 4, 4, 60)
    expect((await lastWeek(em))!.weaker).toBe(true)
    await log(em, '2026-12-18', squats, 4, 5, 60)
    expect((await lastWeek(em))!.weaker).toBe(false)
  })

  test('sessions kept apart on a holiday are held against each other only', async () => {
    const em = await planned()
    await log(em, '2026-12-07', dips, 4, 8, 20)
    await addHoliday(em, { startsOn: '2026-12-14', endsOn: '2026-12-20', note: '' }) // 2
    await keepApart(em, 2, dips, true)
    await log(em, '2026-12-14', dips, 4, 12, 19.5)
    expect((await lastWeek(em))!.weaker).toBe(false)
    await keepApart(em, 2, dips, false)
    expect((await lastWeek(em))!.weaker).toBe(true)
  })

  test('5 % lighter or more is a lighter week, not a weaker one; of kg added to body weight, 5 % of both', async () => {
    const em = await planned()
    await log(em, '2026-12-07', dips, 4, 8, 20)
    await log(em, '2026-12-14', dips, 4, 8, 19)
    expect((await lastWeek(em))!.weaker).toBe(false)
    await putWeighIn(em, '2026-12-07', 80)
    await em.nativeUpdate(Exercise, { id: dips }, { bodyweight: 1 })
    expect((await lastWeek(em))!.weaker).toBe(true)
    await noteSet(em, '2026-12-14', dips, 1, { reps: 8, weightKg: 15 })
    expect((await lastWeek(em))!.weaker).toBe(false)
  })

  test('with an easier setting, not with a harder one', async () => {
    for (const [height, weaker] of [
      [45, true],
      [35, false],
    ] as const) {
      const em = await planned()
      await withBox(em, height)
      await log(em, '2026-12-13', pistols, 3, 5)
      await log(em, '2026-12-20', pistols, 3, height === 45 ? 8 : 3)
      expect((await lastWeek(em))!.weaker).toBe(weaker)
    }
  })

  test('not against sets that hold what the exercise no longer logs', async () => {
    const em = await planned()
    await logSet(em, '2026-12-13', pistols, { reps: 5, easierReps: 4 }) // ended with an easier variation then
    await logSet(em, '2026-12-20', pistols, { reps: 5 })
    expect((await lastWeek(em))!.weaker).toBe(false)
    await em.nativeUpdate(Exercise, { id: pistols }, { easier: 'Box pistols' })
    expect((await lastWeek(em))!.weaker).toBe(true)
  })
})

test('each day by the plan in force on it: a holiday and a new plan within the week', async () => {
  const em = await planned()
  await addHoliday(em, { startsOn: '2026-12-16', endsOn: '2026-12-18', note: '' }) // 2, a copy of the usual week
  await em.nativeDelete(PlanEntry, { planId: 2, weekday: { $in: [3, 5] } })
  await em.insert(PlanEntry, { ...entry, planId: 2, weekday: 4, exerciseId: dips })
  await em.insert(Plan, { startsOn: '2026-12-19', note: '' }) // 3
  for (const weekday of [1, 6]) await em.insert(PlanEntry, { ...entry, planId: 3, weekday, exerciseId: dips })
  await em.insert(PlanEntry, { ...entry, planId: 3, weekday: 7, exerciseId: squats, optional: 1 })
  expect((await lastWeek(em))!.days).toEqual({ done: 0, planned: 3 }) // Monday, Thursday on holiday, Saturday
  await log(em, '2026-12-20', squats, 4, 5, 60)
  expect((await lastWeek(em))!.days).toEqual({ done: 1, planned: 4 }) // Sunday too: optional in the new plan, and done
})

test('an optional exercise done in part makes no planned day', async () => {
  const em = await planned()
  await log(em, '2026-12-20', pistols, 2, 5) // of 3
  expect((await lastWeek(em))!.days).toEqual({ done: 1, planned: 3 })
  await log(em, '2026-12-20', pistols, 3, 5)
  expect((await lastWeek(em))!.days).toEqual({ done: 1, planned: 4 })
})

test('more days than planned: a session on a day without any', async () => {
  const em = await planned()
  for (const [date, exerciseId] of [
    ['2026-12-14', dips],
    ['2026-12-16', dips],
    ['2026-12-18', squats],
    ['2026-12-19', dips],
  ] as const)
    await log(em, date, exerciseId, 4, 8, 20)
  expect((await lastWeek(em))!.days).toEqual({ done: 4, planned: 3 })
})

describe('null, nothing to say', () => {
  test('without sets or a plan', async () => {
    const em = await planned()
    await em.nativeDelete(PlanEntry, {})
    expect(await lastWeek(em)).toBeNull()
    await log(em, '2026-12-15', dips, 1, 8, 20)
    expect((await lastWeek(em))!.days).toEqual({ done: 1, planned: 0 })
  })

  test('with everything skipped, and before the first plan started', async () => {
    const em = await planned()
    for (const [date, exerciseId] of [
      ['2026-12-14', dips],
      ['2026-12-14', squats],
      ['2026-12-16', dips],
      ['2026-12-18', squats],
    ] as const)
      await em.insert(SkippedExercise, { date, exerciseId })
    expect(await lastWeek(em)).toBeNull()
    const weekBefore = () => trainingReview(em, '2026-10-26', '2026-11-01')
    expect(await weekBefore()).toBeNull()
    await addHoliday(em, { startsOn: '2026-10-28', endsOn: '2026-10-28', note: '' }) // (a Wednesday)
    expect((await weekBefore())!.days).toEqual({ done: 0, planned: 3 }) // but a holiday then was planned
    await log(em, '2026-10-26', dips, 4, 8, 20) // sets logged for it later: the first plan applies to it, as everywhere
    expect((await weekBefore())!.days).toEqual({ done: 1, planned: 3 })
  })
})

describe('beside a swap: skipped after some sets, another done instead', () => {
  /** Squats swapped for pistols on the Monday of the week, after so many reps at 60 kg. */
  async function swapped(em: EntityManager, reps: number | null) {
    if (reps !== null) await log(em, '2026-12-14', squats, 1, reps, 60)
    await em.insert(SkippedExercise, { date: '2026-12-14', exerciseId: squats })
    await log(em, '2026-12-14', pistols, 4, 5)
  }

  test('a session cut short makes no lift weaker and no stall, as a whole one in the week does; its progress counts', async () => {
    const em = await planned()
    for (const date of mondaysBefore.slice(1)) await log(em, date, squats, 4, 5, 60) // one short of a stall
    await swapped(em, 3)
    expect(await lastWeek(em)).toMatchObject({ stalled: [], weaker: false })
    await log(em, '2026-12-18', squats, 4, 4, 60)
    expect(await lastWeek(em)).toMatchObject({ stalled: [{ name: 'Squats', sessions: 4 }], weaker: true })
    await noteSet(em, '2026-12-14', squats, 1, { reps: 6, weightKg: 60 })
    expect(await lastWeek(em)).toMatchObject({ bests: [{ name: 'Squats', reps: 6 }], stalled: [], weaker: false })
  })

  test('a planned day with sets done is a planned one, with all of its exercises swapped; an unplanned one is not', async () => {
    const em = await planned()
    await swapped(em, null)
    await em.insert(SkippedExercise, { date: '2026-12-14', exerciseId: dips })
    expect((await lastWeek(em))!.days).toEqual({ done: 1, planned: 3 }) // Monday, Wednesday and Friday
    await em.insert(SkippedExercise, { date: '2026-12-16', exerciseId: dips }) // skipped, and nothing done instead
    await em.insert(SkippedExercise, { date: '2026-12-20', exerciseId: pistols }) // optional, dips instead
    await log(em, '2026-12-20', dips, 1, 8, 20)
    expect((await lastWeek(em))!.days).toEqual({ done: 2, planned: 2 }) // Monday and Friday: Sunday had nothing it asked for
    await log(em, '2026-12-15', dips, 1, 8, 20)
    expect((await lastWeek(em))!.days).toEqual({ done: 3, planned: 2 })
  })

  test('one swapped in is planned in its place: its day counts, done or not, and an optional one once it is done', async () => {
    const em = await planned()
    await log(em, '2026-12-14', dips, 4, 8, 20)
    await swapIn(em, '2026-12-18', squats, pistols) // Friday: nothing done
    expect((await lastWeek(em))!.days).toEqual({ done: 1, planned: 3 }) // Monday, Wednesday and Friday
    await swapIn(em, '2026-12-20', pistols, dips) // Sunday's are optional
    await log(em, '2026-12-20', dips, 2, 8, 20)
    expect((await lastWeek(em))!.days).toEqual({ done: 2, planned: 3 })
    await setSetsDone(em, '2026-12-20', dips, 3)
    expect((await lastWeek(em))!.days).toEqual({ done: 2, planned: 4 })
  })

  test('one swapped in is asked for reps only with the sets it takes over: then its stall is named', async () => {
    const em = await planned()
    await em.nativeDelete(PlanEntry, { exerciseId: pistols }) // (planned on Sundays with reps of their own)
    for (const date of mondaysBefore.slice(1)) await log(em, date, pistols, 4, 5)
    await swapIn(em, '2026-12-14', squats, pistols)
    await log(em, '2026-12-14', pistols, 4, 5)
    expect(await lastWeek(em)).toMatchObject({ stalled: [{ name: 'Pistols', sessions: 4 }] })
    // The squats' sets all done before the swap, none went over to it, nor did their reps: Training has no next step for it.
    await setSetsDone(em, '2026-12-14', squats, 4)
    expect(await lastWeek(em)).toMatchObject({ stalled: [] })
  })
})
