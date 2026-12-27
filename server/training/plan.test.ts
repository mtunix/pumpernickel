// The plans over time at plan.ts's interface, with an em and no HTTP: each plan applies from its start date until the
// next one starts. What the routes decide (parsing, status codes, owner scoping) is in plan.routes.test.ts.
import type { EntityManager } from '@mikro-orm/core'
import { firstUserEm, testDatabase } from '../testing/test-databases.ts'
import { Exercise, Plan, PlanEntry } from './entities.ts'
import {
  addEntry,
  addPlan,
  changeEntry,
  changePlan,
  deleteEntry,
  deletePlan,
  entriesOf,
  hasPlan,
  orderDay,
  planIdOn,
  plansOf,
  takeOutOfPlansFrom,
} from './plan.ts'

beforeEach(() => {
  // Only for startDatabase, which starts plan 1 today; the functions get their dates as arguments.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00') }) // Monday 7 December
})
afterEach(() => vi.useRealTimers())

const entry = { sets: '4', reps: '4–8', notes: '', optional: 0, minutes: null }

/**
 * Push-ups (1) on Mondays and dips (3) on Wednesdays in plan 1 from 2 Nov; from 7 Dec plan 2 has narrow push-ups (2)
 * instead of the push-ups. Each day's entries in their order (position 1).
 */
async function twoPlans() {
  const em = await firstUserEm((await testDatabase()).orm)
  for (const name of ['Push-ups', 'Narrow push-ups', 'Dips']) await em.insert(Exercise, { name })
  await em.nativeUpdate(Plan, { id: 1 }, { startsOn: '2026-11-02' })
  await em.insert(Plan, { startsOn: '2026-12-07', note: 'Narrow for progression' })
  await em.insertMany(PlanEntry, [
    { ...entry, planId: 1, weekday: 1, position: 1, exerciseId: 1 },
    { ...entry, planId: 1, weekday: 3, position: 1, exerciseId: 3 },
    { ...entry, planId: 2, weekday: 1, position: 1, exerciseId: 2 },
    { ...entry, planId: 2, weekday: 3, position: 1, exerciseId: 3 },
  ])
  return em
}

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

const bothPlans = [
  { id: 1, startsOn: '2026-11-02', endsOn: '2026-12-06', note: '' },
  { id: 2, startsOn: '2026-12-07', endsOn: null, note: 'Narrow for progression' },
]

describe('adding a plan', () => {
  test('a new plan starts after the last one', async () => {
    const em = await twoPlans()
    expect(await addPlan(em, { startsOn: '2026-12-07', note: '' })).toEqual({ refused: 'not after the last', lastStartsOn: '2026-12-07' })
    expect(await addPlan(em, { startsOn: '2026-12-01', note: '' })).toEqual({ refused: 'not after the last', lastStartsOn: '2026-12-07' })
    expect(await plansOf(em)).toEqual(bothPlans)
    expect(await storedEntries(em, 3)).toEqual([])
  })

  test("it copies the last plan's entries with their order, minutes and optional", async () => {
    const em = await twoPlans()
    // Plan 2's Monday: dips (position 1) before the narrow push-ups (now position 2), a session of 45 minutes, optional.
    await em.nativeUpdate(PlanEntry, { id: 3 }, { position: 2, minutes: 45 })
    await em.insert(PlanEntry, { ...entry, planId: 2, weekday: 1, position: 1, exerciseId: 3, sets: '3', reps: '8', notes: 'slow', optional: 1 })
    await addPlan(em, { startsOn: '2026-12-14', note: '' })
    expect(await storedEntries(em, 3)).toEqual([
      { weekday: 1, position: 2, exerciseId: 2, sets: '4', reps: '4–8', notes: '', optional: 0, minutes: 45 },
      { weekday: 3, position: 1, exerciseId: 3, sets: '4', reps: '4–8', notes: '', optional: 0, minutes: null },
      { weekday: 1, position: 1, exerciseId: 3, sets: '3', reps: '8', notes: 'slow', optional: 1, minutes: null },
    ])
    expect((await storedEntries(em, 2)).length).toBe(3) // the last one keeps its own
  })

  test('the plan before then ends the day before', async () => {
    const em = await twoPlans()
    expect(await addPlan(em, { startsOn: '2026-12-14', note: 'Deload' })).toEqual({ id: 3, startsOn: '2026-12-14', endsOn: null, note: 'Deload' })
    expect(await plansOf(em)).toEqual([
      bothPlans[0],
      { ...bothPlans[1], endsOn: '2026-12-13' },
      { id: 3, startsOn: '2026-12-14', endsOn: null, note: 'Deload' },
    ])
  })
})

describe("a plan's start date and note", () => {
  /** Plan 3 from 14 Dec after twoPlans. */
  const threePlans = async () => {
    const em = await twoPlans()
    await em.insert(Plan, { startsOn: '2026-12-14', note: '' })
    return em
  }

  test('a start date stays between its neighbours', async () => {
    const em = await threePlans()
    const before = await plansOf(em)
    expect(await changePlan(em, 2, { startsOn: '2026-11-02' })).toEqual({ refused: 'out of order' }) // when the one before starts
    expect(await changePlan(em, 2, { startsOn: '2026-12-14' })).toEqual({ refused: 'out of order' }) // when the one after starts
    expect(await changePlan(em, 1, { startsOn: '2026-12-08' })).toEqual({ refused: 'out of order' }) // after the one after
    expect(await plansOf(em)).toEqual(before)
    expect(await changePlan(em, 2, { startsOn: '2026-12-10' })).toEqual({ id: 2, startsOn: '2026-12-10', endsOn: '2026-12-13', note: 'Narrow for progression' })
    expect((await plansOf(em))[0].endsOn).toBe('2026-12-09')
    // The first plan has none before it (it covers the days before it anyway).
    expect(await changePlan(em, 1, { startsOn: '2025-01-05' })).toEqual({ id: 1, startsOn: '2025-01-05', endsOn: '2026-12-09', note: '' })
  })

  test('a note alone keeps the start date', async () => {
    const em = await twoPlans()
    expect(await changePlan(em, 2, { note: 'Deload' })).toEqual({ id: 2, startsOn: '2026-12-07', endsOn: null, note: 'Deload' })
    expect(await changePlan(em, 2, { startsOn: '2026-12-08' })).toEqual({ id: 2, startsOn: '2026-12-08', endsOn: null, note: 'Deload' })
  })

  test('no such plan', async () => {
    const em = await twoPlans()
    expect(await changePlan(em, 9, { note: 'x' })).toEqual({ refused: 'no such plan' })
    expect(await hasPlan(em, 2)).toBe(true)
    for (const id of [9, 1.5, NaN]) expect(await hasPlan(em, id), String(id)).toBe(false)
  })
})

describe('deleting a plan', () => {
  test('only the last plan can be deleted', async () => {
    const em = await twoPlans()
    expect(await deletePlan(em, 1)).toEqual({ refused: 'not the last' })
    expect(await plansOf(em)).toEqual(bothPlans)
  })

  test('never the only one', async () => {
    const em = await firstUserEm((await testDatabase()).orm)
    expect(await deletePlan(em, 1)).toEqual({ refused: 'the only one' })
    expect(await plansOf(em)).toEqual([{ id: 1, startsOn: '2026-12-07', endsOn: null, note: '' }])
  })

  test('no such plan', async () => {
    const em = await twoPlans()
    for (const id of [9, 1.5, NaN]) expect(await deletePlan(em, id), String(id)).toEqual({ refused: 'no such plan' })
    expect(await plansOf(em)).toEqual(bothPlans)
  })

  test('the plan before goes on again', async () => {
    const em = await twoPlans()
    expect(await deletePlan(em, 2)).toBe('deleted')
    expect(await plansOf(em)).toEqual([{ id: 1, startsOn: '2026-11-02', endsOn: null, note: '' }])
    expect(await planIdOn(em, '2026-12-07')).toBe(1)
    expect(await storedEntries(em, 2)).toEqual([])
  })
})

describe("a plan's entries", () => {
  const fields = { sets: '4', reps: '4–8', notes: '', optional: false }

  /** Where each entry of a plan is: [id, weekday, position], by id. */
  const places = async (em: EntityManager, planId: number) =>
    (await em.fork().find(PlanEntry, { planId }, { orderBy: { id: 'asc' } })).map(({ id, weekday, position }) => [id, weekday, position])

  test('of a plan, or of the plan that applies on a date', async () => {
    const em = await twoPlans()
    // Plan 1's Monday: an entry from before positions (NULL) first, then by position, then by id.
    await em.insert(PlanEntry, { ...entry, planId: 1, weekday: 1, position: null, exerciseId: 2 }) // 5
    await em.insert(PlanEntry, { ...entry, planId: 1, weekday: 1, position: 1, exerciseId: 3 }) // 6
    await em.insert(PlanEntry, { ...entry, planId: 1, weekday: 1, position: 1, exerciseId: 2 }) // 7, the same place as 6
    await em.nativeUpdate(PlanEntry, { id: 1 }, { position: 2 })
    const ids = async (plan: Parameters<typeof entriesOf>[1]) => {
      const entries = await entriesOf(em, plan)
      return 'refused' in entries ? entries : entries.map((entry) => entry.id)
    }
    expect(await ids({ planId: 1 })).toEqual([5, 6, 7, 1, 2])
    expect(await ids({ planId: 2 })).toEqual([3, 4])
    expect(await ids({ on: '2026-12-08' })).toEqual([3, 4])
    expect(await ids({ on: '2026-12-06' })).toEqual([5, 6, 7, 1, 2])
    expect(await ids({ on: '2026-10-26' })).toEqual([5, 6, 7, 1, 2]) // before the first plan: the first
    expect(await ids({ planId: 9 })).toEqual({ refused: 'no such plan' })
  })

  test('a new entry goes to the end of its day', async () => {
    const em = await twoPlans()
    expect(await addEntry(em, { planId: 2 }, { ...fields, weekday: 1, exerciseId: 1, minutes: 30 })).toEqual({ id: 5, apart: false })
    expect(await addEntry(em, { on: '2026-11-30' }, { ...fields, weekday: 1, exerciseId: 3, minutes: null })).toEqual({ id: 6, apart: false })
    expect(await addEntry(em, { planId: 2 }, { ...fields, weekday: 5, exerciseId: 3, minutes: null })).toEqual({ id: 7, apart: false })
    expect(await places(em, 1)).toEqual([
      [1, 1, 1],
      [2, 3, 1],
      [6, 1, 2],
    ])
    expect(await places(em, 2)).toEqual([
      [3, 1, 1],
      [4, 3, 1],
      [5, 1, 2],
      [7, 5, 1],
    ])
    expect((await em.fork().findOneOrFail(PlanEntry, { id: 5 })).minutes).toBe(30)
    expect(await addEntry(em, { planId: 9 }, { ...fields, weekday: 1, exerciseId: 1, minutes: null })).toEqual({ refused: 'no such plan' })
    expect((await places(em, 2)).length).toBe(4)
  })

  test('moved to another weekday it goes to the end of that day; on the same day it keeps its place', async () => {
    const em = await twoPlans()
    await changeEntry(em, 3, { ...fields, weekday: 3, exerciseId: 2 }) // narrow push-ups to Wednesday, after the dips
    expect(await places(em, 2)).toEqual([
      [3, 3, 2],
      [4, 3, 1],
    ])
    expect(await changeEntry(em, 3, { ...fields, weekday: 3, exerciseId: 2, sets: '5' })).toMatchObject({ sets: '5', position: 2 })
    expect(await places(em, 1)).toEqual([
      [1, 1, 1],
      [2, 3, 1],
    ])
  })

  test('minutes left out stay', async () => {
    const em = await twoPlans()
    expect(await changeEntry(em, 3, { ...fields, weekday: 1, exerciseId: 2, minutes: 45 })).toMatchObject({ minutes: 45 })
    expect(await changeEntry(em, 3, { ...fields, weekday: 1, exerciseId: 2, notes: 'slow' })).toMatchObject({ minutes: 45 })
    expect(await changeEntry(em, 3, { ...fields, weekday: 1, exerciseId: 2, minutes: null })).toMatchObject({ minutes: null })
  })

  test('an archived exercise gets no entry, new or changed to it; one that has it already (an ended plan’s) still changes', async () => {
    const em = await twoPlans()
    await em.nativeUpdate(Exercise, { id: 3 }, { archived: 1 }) // the dips, still in both plans
    expect(await addEntry(em, { planId: 2 }, { ...fields, weekday: 1, exerciseId: 3, minutes: null })).toEqual({ refused: 'archived exercise' })
    expect(await changeEntry(em, 3, { ...fields, weekday: 1, exerciseId: 3 })).toEqual({ refused: 'archived exercise' })
    expect((await storedEntries(em, 2)).map((e) => e.exerciseId)).toEqual([2, 3])
    expect(await changeEntry(em, 2, { ...fields, weekday: 3, exerciseId: 3, sets: '5' })).toMatchObject({ exerciseId: 3, sets: '5' })
  })

  test('an id no entry has changes and deletes nothing', async () => {
    const em = await twoPlans()
    for (const id of [9, 1.5, NaN]) {
      expect(await changeEntry(em, id, { ...fields, weekday: 1, exerciseId: 2 }), String(id)).toBeUndefined()
      await deleteEntry(em, id)
    }
    expect((await places(em, 1)).length + (await places(em, 2)).length).toBe(4)
    await deleteEntry(em, 3)
    expect(await places(em, 2)).toEqual([[4, 3, 1]])
  })

  test("a day's order: each of its entries once, first to last", async () => {
    const em = await twoPlans()
    await em.insert(PlanEntry, { ...entry, planId: 1, weekday: 1, position: 2, exerciseId: 2 }) // 5
    await em.insert(PlanEntry, { ...entry, planId: 1, weekday: 1, position: 3, exerciseId: 3 }) // 6
    const before = [
      [1, 1, 1],
      [2, 3, 1],
      [5, 1, 2],
      [6, 1, 3],
    ]
    const refused = { refused: "not the day's entries" }
    expect(await orderDay(em, 1, 1, [])).toEqual(refused)
    expect(await orderDay(em, 1, 1, [6, 6, 1])).toEqual(refused) // one twice, one left out
    expect(await orderDay(em, 1, 1, [6, 5])).toEqual(refused) // one missing
    expect(await orderDay(em, 1, 1, [6, 5, 2])).toEqual(refused) // with Wednesday's
    expect(await orderDay(em, 1, 1, [6, 5, 3])).toEqual(refused) // with plan 2's
    expect(await orderDay(em, 1, 1, ['6', '5', '1'])).toEqual(refused) // ids, not their digits
    expect(await places(em, 1)).toEqual(before)
    expect(await orderDay(em, 1, 1, [6, 1, 5])).toBe('ordered')
    expect(await places(em, 1)).toEqual([
      [1, 1, 2],
      [2, 3, 1],
      [5, 1, 3],
      [6, 1, 1],
    ])
    expect(await places(em, 2)).toEqual([
      [3, 1, 1],
      [4, 3, 1],
    ])
    expect(await orderDay(em, 9, 1, [])).toEqual({ refused: 'no such plan' })
  })
})

describe('archiving an exercise', () => {
  /** The exercises of each plan, by id. */
  const exercisesOfPlans = async (em: EntityManager) =>
    Promise.all([1, 2, 3].map(async (planId) => (await em.fork().find(PlanEntry, { planId }, { orderBy: { id: 'asc' } })).map((e) => e.exerciseId)))

  /** Plan 3 from 14 Dec after twoPlans, with dips on Wednesdays and narrow push-ups on Mondays. */
  const threePlans = async () => {
    const em = await twoPlans()
    await em.insert(Plan, { startsOn: '2026-12-14', note: '' })
    await em.insertMany(PlanEntry, [
      { ...entry, planId: 3, weekday: 1, position: 1, exerciseId: 2 },
      { ...entry, planId: 3, weekday: 3, position: 1, exerciseId: 3 },
    ])
    return em
  }

  test('it leaves the plan of the date and the later ones; earlier plans keep it', async () => {
    const em = await threePlans()
    await takeOutOfPlansFrom(em, 3, '2026-12-09') // the dips, on a Wednesday of plan 2
    expect(await exercisesOfPlans(em)).toEqual([[1, 3], [2], [2]])
  })

  test('a date before the first plan takes it out of all of them', async () => {
    const em = await threePlans()
    await takeOutOfPlansFrom(em, 3, '2026-10-26')
    expect(await exercisesOfPlans(em)).toEqual([[1], [2], [2]])
  })

  /** Archives the dips (3) on 9 December, in plan 2: plan 1 has ended and keeps them. */
  const archiveDips = async (em: EntityManager) => {
    await em.nativeUpdate(Exercise, { id: 3 }, { archived: 1 })
    await takeOutOfPlansFrom(em, 3, '2026-12-09')
  }

  test('an ended plan that goes on again, its follower deleted, no longer has it', async () => {
    const em = await twoPlans()
    await archiveDips(em)
    expect(await deletePlan(em, 2, '2026-12-09')).toBe('deleted')
    expect(await exercisesOfPlans(em)).toEqual([[1], [], []])
  })

  test('nor does one that goes on again as its follower starts later; moved within the past it stays ended and keeps it', async () => {
    const em = await twoPlans()
    await archiveDips(em)
    await changePlan(em, 2, { startsOn: '2026-12-08' }, '2026-12-09')
    expect(await exercisesOfPlans(em)).toEqual([[1, 3], [2], []])
    await changePlan(em, 2, { startsOn: '2026-12-10' }, '2026-12-09')
    expect(await exercisesOfPlans(em)).toEqual([[1], [2], []])
  })
})
