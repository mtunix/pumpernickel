// The training plan: muscle groups, exercises (which groups they train, what Today asks per set, archived), the plans
// (each from a start date until the next one starts, with an optional note) and their weekly entries (sets and reps as
// free text like "5–6"). What was done is in log.ts. The tables are in entities.ts, the routes in plan.routes.ts.
// Through the ORM, as log.ts says: rows are written natively (insert, nativeUpdate, nativeDelete) and read with find.
import type { EntityManager } from '@mikro-orm/core'
import { addDays, localDate } from '../../shared/dates.ts'
import { Exercise, ExerciseGroup, Plan, PlanEntry, SetLog } from './entities.ts'
import { assertBindable, assertForeignIds, compareText, rowId } from '../platform/orm-types.ts'

type PlanRow = { id: number; startsOn: string; note: string }

/** All plans, by start date. Read again each time (refresh): a plan changed in this request is shown as it is now. */
export const plansByStart = async (em: EntityManager): Promise<PlanRow[]> =>
  (await em.find(Plan, {}, { orderBy: { startsOn: 'asc' }, refresh: true })).map(({ id, startsOn, note }) => ({ id, startsOn, note }))

/**
 * On every start: there is always a plan, and every entry belongs to one. The first plan of an existing log starts
 * on its first logged day (it applies to the days before it anyway); of a new one today.
 */
export async function ensurePlan(em: EntityManager) {
  if (!(await em.find(Plan, {}, { limit: 1 })).length) {
    const [first] = await em.find(SetLog, {}, { orderBy: { date: 'asc' }, limit: 1 }) // min(date)
    await em.insert(Plan, { startsOn: first ? String(first.date) : localDate(), note: '' })
  }
  const [firstPlan] = await plansByStart(em)
  await em.nativeUpdate(PlanEntry, { planId: null }, { planId: firstPlan.id })
}

/**
 * The plan that applies on date among plans (by start date): the last one started by then, else the first one.
 * Compared in TypeScript as SQLite compared the text (date may be any text from a request's path).
 */
export const planIdIn = (plans: PlanRow[], date: string) => (plans.findLast((plan) => compareText(plan.startsOn, date) <= 0) ?? plans[0])?.id

/** The plan that applies on date: the last one started by then, else the first one. */
export async function planIdOn(em: EntityManager, date: string): Promise<number> {
  return Number(planIdIn(await plansByStart(em), date))
}

/** A plan as plansOf lists it. */
export type PlanSummary = { id: number; startsOn: string; endsOn: string | null; note: string }

/**
 * Why a change to the plans was refused; nothing was written. plan.routes.ts turns each into a status. 'out of order':
 * a start date not after the plan before it and before the plan after it.
 */
export type Refused =
  | { refused: 'no such plan' }
  | { refused: 'not after the last'; lastStartsOn: string }
  | { refused: 'out of order' }
  | { refused: 'not the last' }
  | { refused: 'the only one' }
type Refusal<Why extends Refused['refused']> = Extract<Refused, { refused: Why }>

/** The plans oldest first, each with the day it ends (the day before the next one starts; null: still going). */
export async function plansOf(em: EntityManager): Promise<PlanSummary[]> {
  const rows = await plansByStart(em)
  return rows.map((row, index) => ({
    id: row.id,
    startsOn: row.startsOn,
    endsOn: index + 1 < rows.length ? addDays(rows[index + 1].startsOn, -1) : null,
    note: row.note,
  }))
}

/** Whether a plan has this id (Number() of what was sent; one no row can have, NaN or 1.5: none, as SQLite found none). */
export async function hasPlan(em: EntityManager, id: number) {
  const plan = rowId(id)
  return plan !== undefined && !!(await em.findOne(Plan, { id: plan }))
}

/**
 * A new plan, starting after the last one, as a copy of its entries (in id order, each with its day, place, minutes
 * and optional), so only what changes needs editing. The plan before it then ends the day before. One transaction.
 */
export async function addPlan(em: EntityManager, plan: { startsOn: string; note: string }): Promise<PlanSummary | Refusal<'not after the last'>> {
  const id = await em.transactional(async (em) => {
    const plans = await plansByStart(em)
    const last = plans[plans.length - 1]
    if (plan.startsOn <= last.startsOn) return { refused: 'not after the last', lastStartsOn: last.startsOn } as const
    const id = Number(await em.insert(Plan, { startsOn: plan.startsOn, note: plan.note }))
    const entries = await em.find(PlanEntry, { planId: last.id }, { orderBy: { id: 'asc' } }) // copied in this order
    await em.insertMany(
      PlanEntry,
      entries.map(({ weekday, position, exerciseId, sets, reps, notes, optional, minutes }) => ({
        planId: id,
        weekday,
        position: position ?? null,
        exerciseId,
        sets,
        reps,
        notes,
        optional,
        minutes: minutes ?? null,
      })),
    )
    return id
  })
  if (typeof id !== 'number') return id
  return (await plansOf(em)).find((plan) => plan.id === id)!
}

/** A plan's start date, after the plan before it and before the plan after it, and its note; each left out stays. */
export async function changePlan(
  em: EntityManager,
  id: number,
  change: { startsOn?: string; note?: string },
): Promise<PlanSummary | Refusal<'no such plan' | 'out of order'>> {
  return em.transactional(async (em) => {
    const plans = await plansOf(em)
    const index = plans.findIndex((plan) => plan.id === id)
    if (index < 0) return { refused: 'no such plan' } as const
    const plan = plans[index]
    const startsOn = change.startsOn ?? plan.startsOn
    const before = plans[index - 1]
    const after = plans[index + 1]
    if ((before && startsOn <= before.startsOn) || (after && startsOn >= after.startsOn)) return { refused: 'out of order' } as const
    await em.nativeUpdate(Plan, { id: plan.id }, { startsOn, note: change.note ?? plan.note })
    return (await plansOf(em))[index]
  })
}

/** Deletes the last plan and its entries, never the only one: the plan before it then goes on again. */
export async function deletePlan(em: EntityManager, id: number): Promise<'deleted' | Refusal<'no such plan' | 'not the last' | 'the only one'>> {
  return em.transactional(async (em) => {
    const plans = await plansByStart(em)
    const last = plans[plans.length - 1]
    if (!plans.some((plan) => plan.id === id)) return { refused: 'no such plan' } as const
    if (plans.length === 1) return { refused: 'the only one' } as const
    if (last.id !== id) return { refused: 'not the last' } as const
    await em.nativeDelete(PlanEntry, { planId: last.id })
    await em.nativeDelete(Plan, { id: last.id })
    return 'deleted' as const
  })
}

/** The links of an exercise to its groups, as given (the old ones go first). */
export async function setExerciseGroups(em: EntityManager, exerciseId: number, groupIds: number[]) {
  await em.nativeDelete(ExerciseGroup, { exerciseId })
  for (const groupId of groupIds) {
    assertBindable(exerciseId, groupId)
    assertForeignIds(groupId)
    await em.insert(ExerciseGroup, { exerciseId, groupId })
  }
}

export const groupIdsOf = async (em: EntityManager, exerciseId: number) =>
  (await em.find(ExerciseGroup, { exerciseId }, { orderBy: { groupId: 'asc' } })).map((link) => link.groupId)

/** Each exercise's activity, by id: the code its sets count as (null: not counted) and the minutes per set. */
export async function exerciseActivities(em: EntityManager) {
  const exercises = await em.find(Exercise, {}, { orderBy: { id: 'asc' } })
  return exercises.map(({ id, activityCode, minutesPerSet }) => ({ id, activityCode, minutesPerSet }))
}

/** Sets the activity an exercise's sets count as and its minutes per set; an id no exercise has changes nothing. */
export async function setExerciseActivity(em: EntityManager, id: number, activityCode: string | null, minutesPerSet: number) {
  await em.nativeUpdate(Exercise, { id }, { activityCode, minutesPerSet })
}

/** Whether an exercise or a logged set is stored. */
export async function hasExercisesOrSets(em: EntityManager) {
  return (await em.find(Exercise, {}, { limit: 1 })).length > 0 || (await em.find(SetLog, {}, { limit: 1 })).length > 0
}

/** The entries of a plan's weekday (as Number() of what was sent; one no row can have: none, as SQLite found none). */
export function entriesOfDay(em: EntityManager, planId: unknown, weekday: unknown) {
  const plan = rowId(planId)
  const day = rowId(weekday)
  return plan === undefined || day === undefined ? Promise.resolve([]) : em.find(PlanEntry, { planId: plan, weekday: day })
}

/** The place after the last entry of a day. */
export const endOfDay = async (em: EntityManager, planId: unknown, weekday: unknown) =>
  Math.max(0, ...(await entriesOfDay(em, planId, weekday)).map((entry) => entry.position ?? 0)) + 1
