// The training plan: the plans (each from a start date until the next one starts, with an optional note), the holidays
// (a plan of their own from their first to their last day instead, and the exercises each keeps apart) and the plans'
// weekly entries (sets and reps as free text like "5–6"). The exercises are in exercises.ts, what was done is in
// log.ts. The tables are in entities.ts, the routes in plan.routes.ts. Through the ORM, as log.ts says: rows are
// written natively (insert, nativeUpdate, nativeDelete) and read with find.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { addDays, localDate } from '../../shared/dates.ts'
import { holidayOn } from '../../shared/training/holidays.ts'
import { type Equipment, equipmentIn, equipmentText } from '../../shared/training/starter/equipment.ts'
import { Exercise, KeptApart, Plan, PlanEntry, SetLog } from './entities.ts'
import { compareText, insertIfNew, plainRows, rowId } from '../platform/orm-types.ts'

export type PlanRow = { id: number; startsOn: string; note: string }

/**
 * A holiday: the id of its plan, its first and last day (YYYY-MM-DD), a note, the exercises it keeps apart (ids) and what
 * equipment there is (null: your usual kit).
 */
export type Holiday = { id: number; startsOn: string; endsOn: string; note: string; apart: number[]; equipment: Equipment[] | null }

/** A holiday's dates and note, and what there is, as added or changed (left out: your usual kit, or as it was). */
export type HolidayDates = Pick<Holiday, 'startsOn' | 'endsOn' | 'note'> & Partial<Pick<Holiday, 'equipment'>>

/** The columns of a holiday added or changed. */
const holidayColumns = ({ equipment, ...dates }: HolidayDates) => ({
  ...dates,
  ...(equipment !== undefined ? { equipment: equipment && equipmentText(equipment) } : {}),
})

/** The usual plans, by start date. Read again each time (refresh): a plan changed in this request is shown as it is now. */
const plansByStart = async (em: EntityManager): Promise<PlanRow[]> =>
  (await em.find(Plan, { kind: 'usual' }, { orderBy: { startsOn: 'asc' }, refresh: true })).map(({ id, startsOn, note }) => ({ id, startsOn, note }))

/** The holidays, by start date (they never overlap), each with the exercises it keeps apart, by id. Read again each time. */
export async function holidaysOf(em: EntityManager): Promise<Holiday[]> {
  const plans = await em.find(Plan, { kind: 'holiday' }, { orderBy: { startsOn: 'asc' }, refresh: true })
  const apart = await em.find(KeptApart, { planId: { $in: plans.map((plan) => plan.id) } }, { orderBy: { exerciseId: 'asc' }, refresh: true })
  return plans.map(({ id, startsOn, endsOn, note, equipment }) => ({
    id,
    startsOn,
    endsOn: endsOn!, // a holiday has one (plans_ends_on_check)
    note,
    apart: apart.filter((row) => row.planId === id).map((row) => row.exerciseId),
    equipment: equipmentIn(equipment),
  }))
}

/**
 * On every start: there is always a plan, and every entry belongs to one. The first plan of an existing log starts
 * on its first logged day (it applies to the days before it anyway); of a new one today.
 */
export async function ensurePlan(em: EntityManager) {
  if (!(await em.find(Plan, { kind: 'usual' }, { limit: 1 })).length) {
    const [first] = await em.find(SetLog, {}, { orderBy: { date: 'asc' }, limit: 1 }) // min(date)
    await em.insert(Plan, { startsOn: first ? String(first.date) : localDate(), note: '' })
  }
  const [firstPlan] = await plansByStart(em)
  await em.nativeUpdate(PlanEntry, { planId: null }, { planId: firstPlan.id })
}

/** What decides the plan of a date: the usual plans over time and the holidays, each by start date. */
export type Calendar = { plans: PlanRow[]; holidays: Holiday[] }

/** The calendar as it is now (read again each time, as plansByStart). */
export const calendarOf = async (em: EntityManager): Promise<Calendar> => ({ plans: await plansByStart(em), holidays: await holidaysOf(em) })

/**
 * The plan that applies on date in the calendar: the holiday's it lies in (first and last day included), else the
 * usual one, the last one started by then, else the first one. Compared in TypeScript as SQLite compared the text (date
 * may be any text from a request's path).
 */
export const planIdIn = ({ plans, holidays }: Calendar, date: string) =>
  holidayOn(holidays, date)?.id ?? (plans.findLast((plan) => compareText(plan.startsOn, date) <= 0) ?? plans[0])?.id

/**
 * Whether a session (an exercise on a date) is kept apart from the usual progression: the date lies in a holiday that
 * keeps that exercise apart, whatever its weekday (an extra too) and whether the holiday still plans it. Worked out
 * each time, never stored per session: the holiday's dates and switches may change afterwards, and its sessions follow.
 */
export const keptApart = (holidays: Holiday[], date: string, exerciseId: number) => !!holidayOn(holidays, date)?.apart.includes(exerciseId)

/** The plan that applies on date: a holiday's, else the usual plan, the last one started by then, else the first. */
export async function planIdOn(em: EntityManager, date: string): Promise<number> {
  return Number(planIdIn(await calendarOf(em), date))
}

/** The usual plan that applies on date, whatever holiday is on then: the last one started by then, else the first. */
export async function usualPlanIdOn(em: EntityManager, date: string): Promise<number> {
  return Number(planIdIn({ plans: await plansByStart(em), holidays: [] }, date))
}

/** A plan as plansOf lists it. */
type PlanSummary = { id: number; startsOn: string; endsOn: string | null; note: string }

/**
 * Why a change to the plans was refused; nothing was written. The routes turn each into a status. 'out of order':
 * a start date not after the plan before it and before the plan after it. Holidays: 'dates', an end before the start;
 * 'overlaps', a day of another holiday (the holiday); 'ended', deleting one that has ended. 'archived exercise': an
 * entry of one (an entry that has it already may keep it: an ended plan's).
 */
export type Refused =
  | { refused: 'no such plan' }
  | { refused: 'not after the last'; lastStartsOn: string }
  | { refused: 'out of order' }
  | { refused: 'not the last' }
  | { refused: 'the only one' }
  | { refused: "not the day's entries" }
  | { refused: 'no such holiday' }
  | { refused: 'dates' }
  | { refused: 'overlaps'; holiday: Holiday }
  | { refused: 'ended' }
  | { refused: 'no such exercise' }
  | { refused: 'archived exercise' }
export type Refusal<Why extends Refused['refused']> = Extract<Refused, { refused: Why }>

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

/** The plan given by id, or the plan that applies on a date (the last one started by then, else the first). */
type PlanChoice = { planId: number } | { on: string }

/** A plan entry's fields, as the routes checked and converted what was sent. */
type EntryFields = { weekday: number; exerciseId: number; sets: string; reps: string; notes: string; optional: boolean }

/** A plan entry as stored, and whether its plan (a holiday's) keeps its exercise apart. */
export type PlanEntryApart = InferEntity<typeof PlanEntry> & { apart: boolean }

/** Whether a plan has this id, as sent (one no row can have, 1.5 or true: none). */
export async function hasPlan(em: EntityManager, id: unknown) {
  const plan = rowId(id)
  return plan !== undefined && !!(await em.findOne(Plan, { id: plan }))
}

/** Copies the entries of a plan into another, in id order, each with its day, place, minutes and optional. */
async function copyEntries(em: EntityManager, from: number, to: number) {
  const entries = await em.find(PlanEntry, { planId: from }, { orderBy: { id: 'asc' } })
  await em.insertMany(
    PlanEntry,
    entries.map(({ weekday, position, exerciseId, sets, reps, notes, optional, minutes }) => ({
      planId: to,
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
}

/** A new usual plan with the entries of another; its id. */
async function copyPlan(em: EntityManager, from: number, { startsOn, note }: { startsOn: string; note: string }) {
  const id = Number(await em.insert(Plan, { startsOn, note }))
  await copyEntries(em, from, id)
  return id
}

/**
 * A new plan, starting after the last one, as a copy of its entries, so only what changes needs editing. The plan
 * before it then ends the day before. One transaction.
 */
export async function addPlan(em: EntityManager, plan: { startsOn: string; note: string }): Promise<PlanSummary | Refusal<'not after the last'>> {
  const id = await em.transactional(async (em) => {
    const plans = await plansByStart(em)
    const last = plans[plans.length - 1]
    if (plan.startsOn <= last.startsOn) return { refused: 'not after the last', lastStartsOn: last.startsOn } as const
    return copyPlan(em, last.id, plan)
  })
  if (typeof id !== 'number') return id
  return (await plansOf(em)).find((plan) => plan.id === id)!
}

/**
 * Splits the usual plan in force on a day, which started before it: from that day until the next plan starts, a copy of
 * it is in force, so what changes in the copy changes no day before. Unlike a new plan (addPlan) also with later ones
 * there. In the caller's transaction.
 */
export async function splitPlan(em: EntityManager, plan: { startsOn: string; note: string }) {
  await copyPlan(em, await usualPlanIdOn(em, plan.startsOn), plan)
}

/**
 * A plan's start date, after the plan before it and before the plan after it, and its note; each left out stays. The
 * plan before may go on again for it (dropArchived).
 */
export async function changePlan(
  em: EntityManager,
  id: number,
  change: { startsOn?: string; note?: string },
  today = localDate(),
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
    await dropArchived(em, today)
    return (await plansOf(em))[index]
  })
}

/**
 * An archived exercise leaves the usual plan that applies on date and the later ones, and the holidays not ended by
 * then; earlier plans and ended holidays keep it. With the em it is given: changeExercise (exercises.ts) calls it in
 * its transaction.
 */
export async function takeOutOfPlansFrom(em: EntityManager, exerciseId: number, date: string) {
  await em.nativeDelete(PlanEntry, { exerciseId, planId: { $in: await plansFrom(em, date) } })
}

/**
 * Takes the archived exercises out of the plan of today, the later ones and the holidays not ended: a change of the
 * plans' dates may have brought one back that had ended, or copied one, which keeps the exercises archived since. In
 * the change's transaction.
 */
async function dropArchived(em: EntityManager, today: string) {
  const archived = (await plainRows(em, Exercise, { archived: 1 }, { fields: ['id'] })).map(({ id }) => id)
  if (archived.length) await em.nativeDelete(PlanEntry, { exerciseId: { $in: archived }, planId: { $in: await plansFrom(em, today) } })
}

/** The exercises (ids) in a usual plan or a holiday that has ended by date: those that plan's days were planned with. */
export const exercisesPlannedBefore = async (em: EntityManager, date: string) =>
  (await plainRows(em, PlanEntry, { planId: { $nin: await plansFrom(em, date) } }, { fields: ['exerciseId'], distinct: true })).map(
    ({ exerciseId }) => exerciseId,
  )

/** The usual plan that applies on date and the later ones, and the holidays not ended by then (ids). */
async function plansFrom(em: EntityManager, date: string) {
  const holidays = (await holidaysOf(em)).filter((holiday) => compareText(holiday.endsOn, date) >= 0)
  return [...(await usualPlansFrom(em, date)), ...holidays].map(({ id }) => id)
}

/** The usual plan that applies on date and the later ones, in their order. */
export async function usualPlansFrom(em: EntityManager, date: string): Promise<PlanRow[]> {
  return usualPlansIn(await plansByStart(em), date)
}

/** Of the usual plans (by start) the one that applies on date and the later ones. */
export function usualPlansIn(plans: PlanRow[], date: string) {
  const inForce = planIdIn({ plans, holidays: [] }, date)
  return plans.filter((plan) => plan.id === inForce || compareText(plan.startsOn, date) > 0)
}

/** The id of the plan chosen, if there is such a plan. */
async function planIdOf(em: EntityManager, plan: PlanChoice) {
  if ('on' in plan) return planIdOn(em, plan.on)
  return (await hasPlan(em, plan.planId)) ? plan.planId : undefined
}

/**
 * Deletes the last plan and its entries, never the only one: the plan before it then goes on again, without the
 * exercises archived since (dropArchived).
 */
export async function deletePlan(
  em: EntityManager,
  id: number,
  today = localDate(),
): Promise<'deleted' | Refusal<'no such plan' | 'not the last' | 'the only one'>> {
  return em.transactional(async (em) => {
    const plans = await plansByStart(em)
    const last = plans[plans.length - 1]
    if (!plans.some((plan) => plan.id === id)) return { refused: 'no such plan' } as const
    if (plans.length === 1) return { refused: 'the only one' } as const
    if (last.id !== id) return { refused: 'not the last' } as const
    await em.nativeDelete(PlanEntry, { planId: last.id })
    await em.nativeDelete(Plan, { id: last.id })
    await dropArchived(em, today)
    return 'deleted' as const
  })
}

/**
 * Why a holiday's dates can't be: an end before the start, or a day of another holiday (but the one given). Read, then
 * written, in one transaction: on SQLite one at a time; on PostgreSQL (READ COMMITTED) two holidays added or moved at
 * the same moment could still both pass and overlap.
 */
function datesProblem(holidays: Holiday[], holiday: HolidayDates, id?: number): Refusal<'dates' | 'overlaps'> | undefined {
  if (compareText(holiday.endsOn, holiday.startsOn) < 0) return { refused: 'dates' }
  const other = holidays.find((h) => h.id !== id && compareText(h.startsOn, holiday.endsOn) <= 0 && compareText(holiday.startsOn, h.endsOn) <= 0)
  return other && { refused: 'overlaps', holiday: other }
}

/**
 * A new holiday, as a copy of the entries of the usual plan in force on its first day, so only what differs needs
 * editing; it keeps no exercise apart yet. Noted late and still on, it leaves out what was archived since
 * (dropArchived). One transaction.
 */
export async function addHoliday(em: EntityManager, holiday: HolidayDates, today = localDate()): Promise<Holiday | Refusal<'dates' | 'overlaps'>> {
  return em.transactional(async (em) => {
    const problem = datesProblem(await holidaysOf(em), holiday)
    if (problem) return problem
    const usual = await usualPlanIdOn(em, holiday.startsOn)
    const id = Number(await em.insert(Plan, { kind: 'holiday', ...holidayColumns(holiday) }))
    await copyEntries(em, usual, id)
    await dropArchived(em, today)
    return (await holidaysOf(em)).find((h) => h.id === id)!
  })
}

/**
 * A holiday's dates (any days, past ones too: its days, logged or not, follow it), note and equipment. An ended one may
 * go on again for it (dropArchived). One transaction.
 */
export async function changeHoliday(
  em: EntityManager,
  id: number,
  holiday: HolidayDates,
  today = localDate(),
): Promise<Holiday | Refusal<'no such holiday' | 'dates' | 'overlaps'>> {
  return em.transactional(async (em) => {
    const holidays = await holidaysOf(em)
    if (!holidays.some((h) => h.id === id)) return { refused: 'no such holiday' } as const
    const problem = datesProblem(holidays, holiday, id)
    if (problem) return problem
    await em.nativeUpdate(Plan, { id }, holidayColumns(holiday))
    await dropArchived(em, today)
    return (await holidaysOf(em)).find((h) => h.id === id)!
  })
}

/**
 * Deletes a holiday, its entries and the exercises it keeps apart while it has not ended by today (its last day
 * included): its days follow the usual plan again. One that has ended stays, as ended plans do: its days were planned
 * with it.
 */
export async function deleteHoliday(em: EntityManager, id: number, today: string): Promise<'deleted' | Refusal<'no such holiday' | 'ended'>> {
  return em.transactional(async (em) => {
    const holiday = (await holidaysOf(em)).find((h) => h.id === id)
    if (!holiday) return { refused: 'no such holiday' } as const
    if (compareText(holiday.endsOn, today) < 0) return { refused: 'ended' } as const
    await em.nativeDelete(PlanEntry, { planId: id })
    await em.nativeDelete(Plan, { id }) // (its kept_apart rows: ON DELETE CASCADE)
    return 'deleted' as const
  })
}

/**
 * Keeps an exercise apart on a holiday, or no longer (apart false): its sessions on the holiday's dates, logged or to
 * come, whether the holiday's plan has entries of it or not (deleted, archived: they stay apart). Archived exercises
 * too. Asked again, it changes nothing. One transaction.
 */
export async function keepApart(
  em: EntityManager,
  holidayId: number,
  exerciseId: number,
  apart: boolean,
): Promise<'kept' | Refusal<'no such holiday' | 'no such exercise'>> {
  return em.transactional(async (em) => {
    if (!(await holidaysOf(em)).some((holiday) => holiday.id === holidayId)) return { refused: 'no such holiday' } as const
    const exercise = rowId(exerciseId)
    if (exercise === undefined || !(await em.findOne(Exercise, { id: exercise }))) return { refused: 'no such exercise' } as const
    const row = { planId: holidayId, exerciseId: exercise }
    if (!apart) await em.nativeDelete(KeptApart, row)
    else await insertIfNew(em, KeptApart, row)
    return 'kept' as const
  })
}

/** The entries of a plan's weekday (as Number() of what was sent; one no row can have: none, as SQLite found none). */
function entriesOfDay(em: EntityManager, planId: unknown, weekday: unknown) {
  const plan = rowId(planId)
  const day = rowId(weekday)
  return plan === undefined || day === undefined ? Promise.resolve([]) : em.find(PlanEntry, { planId: plan, weekday: day })
}

/** The place after the last entry of a day. */
const endOfDay = async (em: EntityManager, planId: unknown, weekday: unknown) =>
  Math.max(0, ...(await entriesOfDay(em, planId, weekday)).map((entry) => entry.position ?? 0)) + 1

/** The exercises a plan keeps apart (a holiday's; a usual plan's: none). */
async function apartIn(em: EntityManager, planId: unknown) {
  const plan = rowId(planId)
  return new Set(plan === undefined ? [] : (await em.find(KeptApart, { planId: plan })).map((row) => row.exerciseId))
}

/**
 * A plan's entries: by weekday, then their order (entries from before positions, NULL, first, as SQLite sorted them),
 * then id. Each says whether the plan keeps its exercise apart.
 */
export async function entriesOf(em: EntityManager, plan: PlanChoice): Promise<PlanEntryApart[] | Refusal<'no such plan'>> {
  const planId = await planIdOf(em, plan)
  if (planId === undefined) return { refused: 'no such plan' }
  const apart = await apartIn(em, planId)
  const entries = await em.find(PlanEntry, { planId }, { orderBy: { weekday: 'asc', position: 'asc nulls first', id: 'asc' } })
  return entries.map((entry) => ({ ...entry, apart: apart.has(entry.exerciseId) }))
}

/** Whether an exercise is archived (none of this id: no; the insert refuses it). */
async function isArchived(em: EntityManager, exerciseId: number) {
  const id = rowId(exerciseId)
  return id !== undefined && (await em.count(Exercise, { id, archived: 1 })) > 0
}

/** A new entry of a plan, at the end of its day; and whether the plan keeps its exercise apart. */
export async function addEntry(
  em: EntityManager,
  plan: PlanChoice,
  entry: EntryFields & { minutes: number | null },
): Promise<{ id: number; apart: boolean } | Refusal<'no such plan' | 'archived exercise'>> {
  const planId = await planIdOf(em, plan)
  if (planId === undefined) return { refused: 'no such plan' }
  if (await isArchived(em, entry.exerciseId)) return { refused: 'archived exercise' }
  const position = await endOfDay(em, planId, entry.weekday)
  const id = Number(await em.insert(PlanEntry, { planId, position, ...entry, optional: entry.optional ? 1 : 0 }))
  return { id, apart: (await apartIn(em, planId)).has(entry.exerciseId) }
}

/**
 * Changes a plan entry, as it is then, with whether its plan keeps its exercise apart (undefined: no such entry; an id
 * no row can have changes nothing, as SQLite found nothing). Moved to another weekday, it goes to the end of that day.
 * minutes left out stay as they are.
 */
export async function changeEntry(
  em: EntityManager,
  id: number,
  entry: EntryFields & { minutes?: number | null },
): Promise<PlanEntryApart | undefined | Refusal<'archived exercise'>> {
  const row = rowId(id)
  if (row === undefined) return undefined
  const before = await em.findOne(PlanEntry, { id: row })
  if (before && before.exerciseId !== entry.exerciseId && (await isArchived(em, entry.exerciseId))) return { refused: 'archived exercise' }
  const moved = before && Number(before.weekday) !== entry.weekday
  const position = moved ? await endOfDay(em, before.planId, entry.weekday) : null
  const { minutes, optional, ...fields } = entry
  await em.nativeUpdate(
    PlanEntry,
    { id: row },
    { ...fields, optional: optional ? 1 : 0, ...(minutes !== undefined ? { minutes } : {}), ...(moved ? { position } : {}) },
  )
  const after = await em.findOne(PlanEntry, { id: row }, { refresh: true })
  return after ? { ...after, apart: (await apartIn(em, after.planId)).has(after.exerciseId) } : undefined
}

/** Deletes a plan entry (an id no row can have deletes nothing, as SQLite found nothing). */
export async function deleteEntry(em: EntityManager, id: number) {
  const row = rowId(id)
  if (row !== undefined) await em.nativeDelete(PlanEntry, { id: row })
}

/** The order of a day's entries: entryIds are each of them once, first to last. One transaction. */
export async function orderDay(
  em: EntityManager,
  planId: number,
  weekday: number,
  entryIds: readonly unknown[],
): Promise<'ordered' | Refusal<'no such plan' | "not the day's entries">> {
  return em.transactional(async (em) => {
    if (!(await hasPlan(em, planId))) return { refused: 'no such plan' } as const
    const day: unknown[] = (await entriesOfDay(em, planId, weekday)).map((entry) => entry.id)
    if (entryIds.length !== day.length || new Set(entryIds).size !== entryIds.length || !entryIds.every((id) => day.includes(id)))
      return { refused: "not the day's entries" } as const
    for (const [index, id] of entryIds.entries()) await em.nativeUpdate(PlanEntry, { id: Number(id) }, { position: index + 1 })
    return 'ordered' as const
  })
}
