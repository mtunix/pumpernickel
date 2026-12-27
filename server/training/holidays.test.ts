// Holidays at plan.ts's and the log's interface, with an em and no HTTP: a holiday's plan applies from its first to its
// last day instead of the usual one, which goes on by itself afterwards. What the routes decide (parsing, status
// codes) is in plan.routes.test.ts, whose rows they are in isolation.test.ts.
import type { EntityManager } from '@mikro-orm/core'
import { firstUserEm, testDatabase } from '../testing/test-databases.ts'
import { Exercise, ExerciseGroup, KeptApart, MuscleGroup, Plan, PlanEntry } from './entities.ts'
import { trainingDay } from './day.ts'
import { noteSet, setSetsDone } from './log.ts'
import {
  addEntry,
  addHoliday,
  addPlan,
  changeEntry,
  changeHoliday,
  changePlan,
  deleteHoliday,
  deletePlan,
  entriesOf,
  holidaysOf,
  keepApart,
  keptApart,
  planIdIn,
  planIdOn,
  plansOf,
  takeOutOfPlansFrom,
} from './plan.ts'
import { trainingDates, trainingSourcesFrom } from './sources.ts'
import { addStarter } from './starter.ts'
import { trainingWeek } from './week.ts'

beforeEach(() => {
  // For startDatabase, which starts plan 1 today, and the starter template; the rest get their dates as arguments.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00') }) // Wednesday 23 December
})
afterEach(() => vi.useRealTimers())

describe('the plan of a date', () => {
  // The usual plan 1 from 2 Nov and plan 2 from 1 Jan, which starts within the holiday (plan 3) of 23 Dec – 3 Jan.
  const calendar = {
    plans: [
      { id: 1, startsOn: '2026-11-02', note: '' },
      { id: 2, startsOn: '2027-01-01', note: '' },
    ],
    holidays: [{ id: 3, startsOn: '2026-12-23', endsOn: '2027-01-03', note: 'Lanzarote', apart: [], equipment: null }],
  }

  test('a holiday from its first to its last day', () => {
    for (const date of ['2026-12-23', '2026-12-27', '2027-01-03']) expect(planIdIn(calendar, date), date).toBe(3)
  })

  test('a usual plan starting within a holiday applies after it', () => {
    expect(planIdIn(calendar, '2027-01-01')).toBe(3)
    expect(planIdIn(calendar, '2027-01-04')).toBe(2)
  })

  test('outside holidays the usual plans, the first also before it starts', () => {
    expect(planIdIn(calendar, '2026-12-22')).toBe(1)
    expect(planIdIn(calendar, '2026-10-01')).toBe(1)
  })
})

const entry = { sets: '4', reps: '8–12', notes: '', optional: 0, minutes: null }

/**
 * Legs (1) and Chest (2); pistols (1, legs) and dips (2, chest). The usual plan 1 from 2 Nov has pistols and dips on
 * Wednesdays and dips on Saturdays (entries 1–3); plan 2 from 14 Dec the same, its Wednesday's dips 45 minutes in all
 * (entries 4–6).
 */
async function usualPlans() {
  const em = await firstUserEm((await testDatabase()).orm)
  for (const name of ['Legs', 'Chest']) await em.insert(MuscleGroup, { name })
  for (const name of ['Pistols', 'Dips']) await em.insert(Exercise, { name })
  await em.insert(ExerciseGroup, { exerciseId: 1, groupId: 1 })
  await em.insert(ExerciseGroup, { exerciseId: 2, groupId: 2 })
  await em.nativeUpdate(Plan, { id: 1 }, { startsOn: '2026-11-02' })
  await em.insert(Plan, { startsOn: '2026-12-14', note: '' })
  for (const planId of [1, 2])
    await em.insertMany(PlanEntry, [
      { ...entry, planId, weekday: 3, position: 1, exerciseId: 1 },
      { ...entry, planId, weekday: 3, position: 2, exerciseId: 2, minutes: planId === 2 ? 45 : null },
      { ...entry, planId, weekday: 6, position: 1, exerciseId: 2 },
    ])
  return em
}

const lanzarote = { startsOn: '2026-12-23', endsOn: '2027-01-03', note: 'Lanzarote' }

/** A plan's entries as stored, by id. */
const storedEntries = async (em: EntityManager, planId: number) =>
  (await em.fork().find(PlanEntry, { planId }, { orderBy: { id: 'asc' } })).map(({ weekday, position, exerciseId, sets, reps, notes, optional, minutes }) => ({
    weekday,
    position,
    exerciseId,
    sets,
    reps,
    notes,
    optional,
    minutes: minutes ?? null,
  }))

/** Plan 2's entries as stored: what a holiday from 14 Dec on starts with. */
const plan2Entries = [
  { weekday: 3, position: 1, exerciseId: 1, sets: '4', reps: '8–12', notes: '', optional: 0, minutes: null },
  { weekday: 3, position: 2, exerciseId: 2, sets: '4', reps: '8–12', notes: '', optional: 0, minutes: 45 },
  { weekday: 6, position: 1, exerciseId: 2, sets: '4', reps: '8–12', notes: '', optional: 0, minutes: null },
]

describe('holidays', () => {
  test('a new holiday copies the usual plan in force on its first day; the plans over time leave it out', async () => {
    const em = await usualPlans()
    expect(await addHoliday(em, lanzarote)).toEqual({ id: 3, ...lanzarote, apart: [], equipment: null })
    expect(await storedEntries(em, 3)).toEqual(plan2Entries)
    expect(await addHoliday(em, { startsOn: '2026-12-01', endsOn: '2026-12-06', note: '' })).toEqual({
      id: 4,
      startsOn: '2026-12-01',
      endsOn: '2026-12-06',
      note: '',
      apart: [],
      equipment: null,
    })
    expect(await storedEntries(em, 4)).toEqual(plan2Entries.map((row) => ({ ...row, minutes: null }))) // plan 1's
    expect(await holidaysOf(em)).toEqual([
      { id: 4, startsOn: '2026-12-01', endsOn: '2026-12-06', note: '', apart: [], equipment: null },
      { id: 3, ...lanzarote, apart: [], equipment: null },
    ])
    expect(await plansOf(em)).toEqual([
      { id: 1, startsOn: '2026-11-02', endsOn: '2026-12-13', note: '' },
      { id: 2, startsOn: '2026-12-14', endsOn: null, note: '' },
    ])
  })

  test('it ends on or after its first day and overlaps no other holiday; refused, nothing is written', async () => {
    const em = await usualPlans()
    await addHoliday(em, lanzarote)
    expect(await addHoliday(em, { startsOn: '2027-01-10', endsOn: '2027-01-09', note: '' })).toEqual({ refused: 'dates' })
    const overlaps = { refused: 'overlaps', holiday: { id: 3, ...lanzarote, apart: [], equipment: null } }
    expect(await addHoliday(em, { startsOn: '2027-01-03', endsOn: '2027-01-10', note: '' })).toEqual(overlaps) // its last day
    expect(await addHoliday(em, { startsOn: '2026-12-01', endsOn: '2026-12-23', note: '' })).toEqual(overlaps) // its first day
    expect(await addHoliday(em, { startsOn: '2026-12-01', endsOn: '2027-02-01', note: '' })).toEqual(overlaps) // around it
    expect(await holidaysOf(em)).toEqual([{ id: 3, ...lanzarote, apart: [], equipment: null }])
    expect(await addHoliday(em, { startsOn: '2027-01-04', endsOn: '2027-01-04', note: '' })).toMatchObject({ startsOn: '2027-01-04' }) // the day after
  })

  test('its dates and note change, to past days too; the same refusals', async () => {
    const em = await usualPlans()
    await addHoliday(em, lanzarote)
    const ski = { startsOn: '2027-02-01', endsOn: '2027-02-07', note: 'Ski' }
    await addHoliday(em, ski) // 4
    const earlier = { startsOn: '2026-12-20', endsOn: '2027-01-01', note: 'Back early' }
    expect(await changeHoliday(em, 3, earlier)).toEqual({ id: 3, ...earlier, apart: [], equipment: null })
    expect(await changeHoliday(em, 3, { ...earlier, endsOn: '2026-12-19' })).toEqual({ refused: 'dates' })
    expect(await changeHoliday(em, 3, { ...earlier, endsOn: '2027-02-01' })).toEqual({
      refused: 'overlaps',
      holiday: { id: 4, ...ski, apart: [], equipment: null },
    })
    for (const id of [1, 9, 1.5, NaN]) expect(await changeHoliday(em, id, lanzarote), String(id)).toEqual({ refused: 'no such holiday' })
    expect(await holidaysOf(em)).toEqual([
      { id: 3, ...earlier, apart: [], equipment: null },
      { id: 4, ...ski, apart: [], equipment: null },
    ])
  })

  test('deleted while it has not ended, its days follow the usual plan again; an ended one stays', async () => {
    const em = await usualPlans()
    await addHoliday(em, { startsOn: '2026-12-01', endsOn: '2026-12-06', note: '' }) // 3
    await addHoliday(em, lanzarote) // 4
    expect(await deleteHoliday(em, 3, '2026-12-23')).toEqual({ refused: 'ended' })
    expect(await deleteHoliday(em, 4, '2027-01-03')).toBe('deleted') // on its last day
    expect(await storedEntries(em, 4)).toEqual([])
    expect(await planIdOn(em, '2026-12-23')).toBe(2)
    for (const id of [1, 4, 9, 1.5, NaN]) expect(await deleteHoliday(em, id, '2026-12-23'), String(id)).toEqual({ refused: 'no such holiday' })
    expect(await holidaysOf(em)).toEqual([{ id: 3, startsOn: '2026-12-01', endsOn: '2026-12-06', note: '', apart: [], equipment: null }])
  })

  test('on its dates its plan is the plan of the date, for its entries too', async () => {
    const em = await usualPlans()
    await addHoliday(em, lanzarote) // entries 7–9
    expect(await planIdOn(em, '2026-12-23')).toBe(3)
    expect(await planIdOn(em, '2027-01-04')).toBe(2)
    const fields = { weekday: 5, exerciseId: 1, sets: '3', reps: '5', notes: '', optional: false, minutes: null }
    expect(await addEntry(em, { on: '2026-12-25' }, fields)).toEqual({ id: 10, apart: false })
    const ids = async (on: string) => {
      const entries = await entriesOf(em, { on })
      return 'refused' in entries ? entries : entries.map((entry) => entry.id)
    }
    expect(await ids('2026-12-23')).toEqual([7, 8, 10, 9])
    expect(await ids('2027-01-04')).toEqual([4, 5, 6])
  })

  test('the plans over time leave holidays alone: after the last usual plan, a copy of it, never of a holiday', async () => {
    const em = await usualPlans()
    await addHoliday(em, lanzarote) // 3, entries 7–9
    await em.nativeUpdate(PlanEntry, { id: 8 }, { sets: '3' })
    expect(await addPlan(em, { startsOn: '2026-12-21', note: '' })).toEqual({ id: 4, startsOn: '2026-12-21', endsOn: null, note: '' })
    expect(await storedEntries(em, 4)).toEqual(plan2Entries)
    expect(await changePlan(em, 3, { note: 'x' })).toEqual({ refused: 'no such plan' })
    expect(await deletePlan(em, 3)).toEqual({ refused: 'no such plan' })
    expect(await holidaysOf(em)).toEqual([{ id: 3, ...lanzarote, apart: [], equipment: null }])
  })

  test('an archived exercise leaves the holidays not ended by then; ended ones keep it', async () => {
    const em = await usualPlans()
    await addHoliday(em, { startsOn: '2026-12-01', endsOn: '2026-12-06', note: '' }) // 3
    await addHoliday(em, lanzarote) // 4
    await addHoliday(em, { startsOn: '2027-02-01', endsOn: '2027-02-07', note: 'Ski' }) // 5
    await takeOutOfPlansFrom(em, 2, '2026-12-23') // the dips
    const exercisesOf = async (planId: number) => (await storedEntries(em, planId)).map((row) => row.exerciseId)
    expect([await exercisesOf(1), await exercisesOf(2)]).toEqual([[1, 2, 2], [1]])
    expect([await exercisesOf(3), await exercisesOf(4), await exercisesOf(5)]).toEqual([[1, 2, 2], [1], [1]])
  })

  test('an archived exercise is not in a holiday added late that is still on, nor in an ended one that goes on again', async () => {
    const em = await usualPlans()
    await em.nativeUpdate(Exercise, { id: 2 }, { archived: 1 })
    await takeOutOfPlansFrom(em, 2, '2026-12-23') // the dips: plan 1, ended, keeps them
    const exercisesOf = async (planId: number) => (await storedEntries(em, planId)).map((row) => row.exerciseId)
    // Both start in plan 1 and copy it.
    const week = { startsOn: '2026-12-01', endsOn: '2026-12-06', note: '' }
    await addHoliday(em, week, '2026-12-23') // 3, over by then
    expect(await exercisesOf(3)).toEqual([1, 2, 2])
    await addHoliday(em, { startsOn: '2026-12-10', endsOn: '2026-12-23', note: '' }, '2026-12-23') // 4, its last day
    expect(await exercisesOf(4)).toEqual([1])
    await deleteHoliday(em, 4, '2026-12-23')
    await changeHoliday(em, 3, { ...week, endsOn: '2026-12-22' }, '2026-12-23')
    expect(await exercisesOf(3)).toEqual([1, 2, 2])
    await changeHoliday(em, 3, { ...week, endsOn: '2026-12-23' }, '2026-12-23')
    expect(await exercisesOf(3)).toEqual([1])
  })

  test("a starter template fills the usual plan of today, not the holiday's", async () => {
    const em = await firstUserEm((await testDatabase()).orm) // plan 1 from today, empty
    await addHoliday(em, lanzarote) // 2, empty as well
    expect(await addStarter(em, { template: 'full-body' })).toMatchObject({ entries: 16 })
    expect(await em.fork().count(PlanEntry, { planId: 1 })).toBe(16)
    expect(await em.fork().count(PlanEntry, { planId: 2 })).toBe(0)
  })
})

describe("a holiday's week counts as the plan of its dates", () => {
  /** The holiday 23 Dec – 3 Jan without Saturday's dips, its Wednesday's dips 3 sets of 30 minutes in all. */
  async function onHoliday() {
    const em = await usualPlans()
    await addHoliday(em, lanzarote) // entries 7 (pistols), 8 (Wednesday's dips), 9 (Saturday's dips)
    await em.nativeDelete(PlanEntry, { id: 9 })
    await em.nativeUpdate(PlanEntry, { id: 8 }, { sets: '3', minutes: 30 })
    return em
  }

  test("the week's sets still planned", async () => {
    const em = await onHoliday()
    // From Monday 21 Dec: Wednesday's pistols (4) and dips (3); no dips on Saturday (8 sets of dips as usual).
    const { groups } = await trainingWeek(em, '2026-12-21', '2026-12-21')
    expect(groups.map(({ name, setsPlanned }) => [name, setsPlanned])).toEqual([
      ['Legs', 4],
      ['Chest', 3],
    ])
  })

  test('the planned activity of a day', async () => {
    const em = await onHoliday()
    const sources = await trainingSourcesFrom(em, '2026-12-23', '2027-01-06')
    const dips = (date: string) => sources(date).find((source) => source.name === 'Dips')!.plan
    expect(dips('2026-12-23')).toEqual({ sets: '3', minutes: 30, optional: false })
    expect(dips('2026-12-26')).toBeNull() // Saturday
    expect(dips('2027-01-06')).toEqual({ sets: '4', minutes: 45, optional: false }) // back: plan 2
  })

  test('the training days', async () => {
    const em = await onHoliday()
    // Wednesdays and Saturdays as usual; on holiday Wednesdays only.
    expect([...(await trainingDates(em, '2026-12-21', '2027-01-10'))].sort()).toEqual(['2026-12-23', '2026-12-30', '2027-01-06', '2027-01-09'])
  })
})

describe('kept apart', () => {
  const fields = { sets: '4', reps: '8–12', notes: '', optional: false, minutes: null }

  test('a holiday keeps exercises apart, by id; asked again, nothing changes; a usual plan is no holiday', async () => {
    const em = await usualPlans()
    await addHoliday(em, lanzarote) // 3
    expect(await keepApart(em, 3, 2, true)).toBe('kept')
    expect(await keepApart(em, 3, 2, true)).toBe('kept')
    expect(await keepApart(em, 3, 1, true)).toBe('kept')
    expect(await holidaysOf(em)).toEqual([{ id: 3, ...lanzarote, apart: [1, 2], equipment: null }])
    expect(await keepApart(em, 3, 1, false)).toBe('kept')
    expect(await keepApart(em, 3, 1, false)).toBe('kept')
    for (const id of [1, 9, 1.5, NaN]) expect(await keepApart(em, id, 1, true), String(id)).toEqual({ refused: 'no such holiday' })
    for (const id of [9, 1.5, NaN]) expect(await keepApart(em, 3, id, true), String(id)).toEqual({ refused: 'no such exercise' })
    expect(await holidaysOf(em)).toEqual([{ id: 3, ...lanzarote, apart: [2], equipment: null }])
    expect(await em.fork().count(KeptApart, {})).toBe(1)
  })

  test("it outlives the holiday's entries of the exercise, deleted or archived; an archived exercise can be kept apart", async () => {
    const em = await usualPlans()
    await addHoliday(em, lanzarote) // 3: entries 7 (pistols), 8 and 9 (dips)
    await keepApart(em, 3, 2, true)
    await em.nativeDelete(PlanEntry, { planId: 3, exerciseId: 2 })
    await em.nativeUpdate(Exercise, { id: 1 }, { archived: 1 })
    await takeOutOfPlansFrom(em, 1, '2026-12-23') // the pistols archived
    expect(await keepApart(em, 3, 1, true)).toBe('kept')
    expect(await holidaysOf(em)).toEqual([{ id: 3, ...lanzarote, apart: [1, 2], equipment: null }])
  })

  test('it goes with the holiday, and with an exercise deleted for good', async () => {
    const em = await usualPlans()
    await addHoliday(em, lanzarote) // 3
    await keepApart(em, 3, 1, true)
    await keepApart(em, 3, 2, true)
    await em.nativeDelete(Exercise, { id: 1 })
    expect(await holidaysOf(em)).toEqual([{ id: 3, ...lanzarote, apart: [2], equipment: null }])
    await deleteHoliday(em, 3, '2026-12-23')
    expect(await em.fork().count(KeptApart, {})).toBe(0)
  })

  test("a holiday's entries say whether it keeps their exercise apart; a usual plan's never", async () => {
    const em = await usualPlans()
    await addHoliday(em, lanzarote) // 3: entries 7 (pistols), 8 and 9 (dips)
    await keepApart(em, 3, 2, true)
    const aparts = async (planId: number) => {
      const entries = await entriesOf(em, { planId })
      return 'refused' in entries ? entries : entries.map(({ id, apart }) => [id, apart])
    }
    expect(await aparts(3)).toEqual([
      [7, false],
      [8, true],
      [9, true],
    ])
    expect(await aparts(2)).toEqual([
      [4, false],
      [5, false],
      [6, false],
    ])
    expect(await addEntry(em, { planId: 3 }, { ...fields, weekday: 5, exerciseId: 2 })).toEqual({ id: 10, apart: true })
    expect(await addEntry(em, { planId: 2 }, { ...fields, weekday: 5, exerciseId: 2 })).toEqual({ id: 11, apart: false })
    expect(await changeEntry(em, 7, { ...fields, weekday: 3, exerciseId: 2 })).toMatchObject({ id: 7, exerciseId: 2, apart: true }) // pistols became dips
  })
})

describe('a session kept apart: an exercise kept apart in a holiday, on its dates', () => {
  // Dips (2) kept apart on the holiday 23 Dec – 3 Jan, not on the one in March.
  const holidays = [
    { id: 3, startsOn: '2026-12-23', endsOn: '2027-01-03', note: '', apart: [2], equipment: null },
    { id: 4, startsOn: '2027-03-01', endsOn: '2027-03-07', note: '', apart: [], equipment: null },
  ]

  // (Which holiday a date lies in: shared/training/holidays.test.ts.)
  test('only the exercises that holiday keeps apart', () => {
    expect(keptApart(holidays, '2026-12-30', 2)).toBe(true) // dips
    expect(keptApart(holidays, '2026-12-30', 1)).toBe(false) // pistols
    expect(keptApart(holidays, '2027-03-03', 2)).toBe(false) // the dips in March
  })
})

describe('"Last time" of a session kept apart', () => {
  /**
   * Dips at 20 kg on Sunday 20 Dec; the holiday 23 Dec – 3 Jan (3) keeping dips apart, done there at 0 kg on
   * Wednesday 23 Dec and 30 Dec; pistols on 23 Dec, as at home.
   */
  async function dipsOnHoliday() {
    const em = await usualPlans()
    await addHoliday(em, lanzarote) // entries 7 (pistols), 8 (Wednesday's dips), 9 (Saturday's)
    await keepApart(em, 3, 2, true)
    const log = async (date: string, exerciseId: number, reps: number, weightKg: number | null) => {
      await setSetsDone(em, date, exerciseId, 1)
      await noteSet(em, date, exerciseId, 1, { reps, weightKg })
    }
    await log('2026-12-20', 2, 8, 20)
    await log('2026-12-23', 2, 12, 0)
    await log('2026-12-23', 1, 5, null)
    await log('2026-12-30', 2, 13, 0)
    return em
  }

  /** The date of "Last time" of an exercise on a date's Training day. */
  const lastTime = async (em: EntityManager, date: string, exerciseId: number) =>
    (await trainingDay(em, date)).entries.find((entry) => entry.exerciseId === exerciseId)!.previous?.date ?? null

  test('on holiday the last session kept apart; back home the last one not', async () => {
    const em = await dipsOnHoliday()
    expect(await lastTime(em, '2026-12-23', 2)).toBeNull() // none kept apart before
    expect(await lastTime(em, '2026-12-30', 2)).toBe('2026-12-23')
    expect(await lastTime(em, '2027-01-06', 2)).toBe('2026-12-20') // back: not the holiday's at 0 kg
    expect(await lastTime(em, '2027-01-06', 1)).toBe('2026-12-23') // pistols, done as at home
  })

  test("the next holiday's go on from the last one kept apart", async () => {
    const em = await dipsOnHoliday()
    await setSetsDone(em, '2027-01-06', 2, 1) // back home, at 22.5 kg
    await noteSet(em, '2027-01-06', 2, 1, { reps: 8, weightKg: 22.5 })
    await addHoliday(em, { startsOn: '2027-03-01', endsOn: '2027-03-07', note: '' }) // 4
    await keepApart(em, 4, 2, true)
    expect(await lastTime(em, '2027-03-03', 2)).toBe('2026-12-30')
  })

  test('an extra of the exercise on holiday is kept apart too', async () => {
    const em = await dipsOnHoliday()
    await setSetsDone(em, '2026-12-31', 2, 1) // Thursday: no dips in the holiday's plan
    await noteSet(em, '2026-12-31', 2, 1, { reps: 14, weightKg: 0 })
    expect(await lastTime(em, '2026-12-31', 2)).toBe('2026-12-30')
    expect(await lastTime(em, '2027-01-06', 2)).toBe('2026-12-20') // back: not the extra at 0 kg
  })

  test("the holiday's dates and switch decide, as they are now", async () => {
    const em = await dipsOnHoliday()
    await changeHoliday(em, 3, { ...lanzarote, startsOn: '2026-12-24' }) // 23 Dec is a usual day now
    expect(await lastTime(em, '2027-01-06', 2)).toBe('2026-12-23')
    await keepApart(em, 3, 2, false)
    expect(await lastTime(em, '2027-01-06', 2)).toBe('2026-12-30')
  })

  test('its sessions stay kept apart when the holiday no longer plans the exercise: its entries deleted', async () => {
    const em = await dipsOnHoliday()
    await em.nativeDelete(PlanEntry, { planId: 3, exerciseId: 2 })
    expect(await lastTime(em, '2027-01-06', 2)).toBe('2026-12-20')
  })

  test('… the exercise archived', async () => {
    const em = await dipsOnHoliday()
    await takeOutOfPlansFrom(em, 2, '2026-12-31') // from the usual plan too: back home, dips are an extra
    await setSetsDone(em, '2027-01-06', 2, 1)
    expect(await lastTime(em, '2027-01-06', 2)).toBe('2026-12-20')
  })

  test('… its entries changed to another exercise', async () => {
    const em = await dipsOnHoliday()
    for (const [id, weekday] of [
      [8, 3],
      [9, 6],
    ])
      await changeEntry(em, id, { weekday, exerciseId: 1, sets: '4', reps: '8–12', notes: '', optional: false })
    expect(await lastTime(em, '2027-01-06', 2)).toBe('2026-12-20')
  })

  test('the day says its holiday and which of its sessions are kept apart', async () => {
    const em = await dipsOnHoliday()
    const day = async (date: string) => {
      const { holiday, entries } = await trainingDay(em, date)
      return { holiday, apart: entries.map((entry) => [entry.exerciseId, entry.apart]) }
    }
    expect(await day('2026-12-30')).toEqual({
      holiday: { id: 3, ...lanzarote, apart: [2], equipment: null },
      apart: [
        [1, false],
        [2, true],
      ],
    })
    expect(await day('2027-01-06')).toEqual({
      holiday: null,
      apart: [
        [1, false],
        [2, false],
      ],
    })
  })
})
