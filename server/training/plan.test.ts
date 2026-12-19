// The plans over time at plan.ts's interface, with an em and no HTTP: each plan applies from its start date until the
// next one starts. What the routes decide (parsing, status codes, owner scoping) is in plan.routes.test.ts.
import type { EntityManager } from '@mikro-orm/core'
import { firstUserEm, testDatabase } from '../testing/test-databases.ts'
import { Exercise, Plan, PlanEntry } from './entities.ts'
import { addPlan, changePlan, deletePlan, hasPlan, planIdOn, plansOf } from './plan.ts'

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
