// The plan's routes (plan.ts reads and writes it): the muscle groups (/api/groups), the plans (/api/plans), the holidays
// (/api/holidays) and their entries (/api/plan, and a day's order); with the checks of what they are sent and the
// shapes they answer with. The exercises' are in exercises.routes.ts.
import type { Express, Response } from 'express'
import { isDate, localDate } from '../../shared/dates.ts'
import { requestEm } from '../platform/request-em.ts'
import { type Equipment, equipmentProblem } from '../../shared/training/starter/equipment.ts'
import { MuscleGroup } from './entities.ts'
import { t } from '../../shared/i18n/index.ts'
import { assertBindable, rowId, storedAlike } from '../platform/orm-types.ts'
import {
  addEntry,
  addPlan,
  changeEntry,
  changePlan,
  deleteEntry,
  deletePlan,
  entriesOf,
  hasPlan,
  type HolidayDates,
  holidaysOf,
  addHoliday,
  changeHoliday,
  deleteHoliday,
  keepApart,
  type PlanEntryApart,
  orderDay,
  plansOf,
  type Refused,
} from './plan.ts'

/** A plan entry's minutes: none (null), or more than 0 and at most a day. */
export const isPlanMinutes = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1440)

/** For a plan entry's weekday that the databases would store differently (storedAlike): 1.5 stayed 1.5 in SQLite. */
const weekdayError = 'weekday is a whole number from 1 (Monday) to 7.'

/**
 * Why a plan entry's body is none (400), or undefined: a weekday 1–7 and an exercise's id (numbers, or their digits),
 * sets, reps and notes as text, optional true or false (left out: no). The whole entry, also to change one: a field
 * left out was a 500 (a value no database statement takes), before anything was written.
 */
function entryProblem(body: Record<string, unknown> | undefined) {
  const { weekday, exerciseId, sets, reps, notes, optional } = body ?? {}
  const whole = (value: unknown) => (typeof value === 'number' || (typeof value === 'string' && value !== '')) && storedAlike(value)
  if (!whole(weekday) || Number(weekday) < 1 || Number(weekday) > 7) return weekdayError
  if (typeof exerciseId !== 'number' && typeof exerciseId !== 'string') return "exerciseId is an exercise's id."
  for (const [name, value] of Object.entries({ sets, reps, notes })) if (typeof value !== 'string') return `${name} is text.`
  if (optional !== undefined && typeof optional !== 'boolean') return 'optional is true or false.'
  return undefined
}

/** A plan entry's exercise as a number: NaN, which names none, for text that is no id in digits ('0x1', which Number() takes for 1). */
const exerciseIdOf = (value: unknown) => (storedAlike(value) ? Number(value) : NaN)

/**
 * A holiday as sent (POST, and PUT: the whole holiday), or why it is none (400): its first and last day as dates, the
 * last not before the first, a note as text (left out: none; trimmed) and what equipment there is (left out: your usual
 * kit, or as it was: an app from before it changes the dates).
 */
function holidayOf(body: Record<string, unknown> | undefined): HolidayDates | { problem: string } {
  const { startsOn, endsOn, note = '', equipment } = body ?? {}
  if (!isDate(startsOn) || !isDate(endsOn) || endsOn < startsOn) return { problem: t().training.holidayDates }
  if (typeof note !== 'string') return { problem: 'note is text.' }
  const problem = equipmentProblem(equipment)
  if (problem) return { problem }
  return { startsOn, endsOn, note: note.trim(), equipment: equipment as Equipment[] | null | undefined }
}

/** A plan entry as the API sends it (optional as true or false; apart: whether its plan keeps its exercise apart). */
const entryOf = (row: PlanEntryApart) => ({
  id: row.id,
  weekday: row.weekday,
  exerciseId: row.exerciseId,
  sets: row.sets,
  reps: row.reps,
  notes: row.notes,
  optional: row.optional === 1,
  minutes: row.minutes ?? null,
  apart: row.apart,
})

/** The answer to a change of the plans that plan.ts refused. */
function refuse(res: Response, refusal: Refused) {
  switch (refusal.refused) {
    case 'no such plan':
      return res.status(404).json({ error: t().training.noSuchPlan })
    case 'not after the last':
      return res.status(409).json({ error: t().training.planAfterLast(refusal.lastStartsOn) })
    case 'out of order':
      return res.status(409).json({ error: t().training.planBetween })
    case 'not the last':
    case 'the only one':
      return res.status(409).json({ error: t().training.onlyLastPlan })
    case "not the day's entries":
      return res.status(400).json({ error: t().training.order })
    case 'no such holiday':
      return res.status(404).json({ error: t().training.noSuchHoliday })
    case 'dates':
      return res.status(400).json({ error: t().training.holidayDates })
    case 'overlaps':
      return res.status(409).json({ error: t().training.holidayOverlaps(refusal.holiday.startsOn, refusal.holiday.endsOn) })
    case 'ended':
      return res.status(409).json({ error: t().training.holidayEnded })
    case 'no such exercise':
      return res.status(404).json({ error: t().training.noSuchExercise })
    case 'archived exercise':
      return res.status(400).json({ error: t().training.archivedExercise })
  }
}

export function registerPlanRoutes(app: Express) {
  app.get('/api/groups', async (_req, res) => {
    res.json((await requestEm().find(MuscleGroup, {}, { orderBy: { id: 'asc' } })).map(({ id, name }) => ({ id, name })))
  })

  app.post('/api/groups', async (req, res) => {
    const { name } = req.body
    assertBindable(name)
    const id = Number(await requestEm().insert(MuscleGroup, { name }))
    res.status(201).json({ id, name })
  })

  app.put('/api/groups/:id', async (req, res) => {
    const id = Number(req.params.id)
    const { name } = req.body
    assertBindable(name)
    const row = rowId(id) // one no row can have changes nothing, as SQLite found nothing
    if (row !== undefined) await requestEm().nativeUpdate(MuscleGroup, { id: row }, { name })
    res.json({ id, name })
  })

  app.delete('/api/groups/:id', async (req, res) => {
    const id = rowId(req.params.id)
    if (id !== undefined) await requestEm().nativeDelete(MuscleGroup, { id })
    res.status(204).end()
  })

  app.get('/api/plans', async (_req, res) => {
    res.json(await plansOf(requestEm()))
  })

  // A new plan starts after the last one, as a copy of its entries, so only what changes needs editing.
  app.post('/api/plans', async (req, res) => {
    const { startsOn } = req.body ?? {}
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : ''
    if (!isDate(startsOn)) return res.status(400).json({ error: t().training.planStart })
    const plan = await addPlan(requestEm(), { startsOn, note })
    if ('refused' in plan) return refuse(res, plan)
    res.status(201).json(plan)
  })

  // Its start date (between the plans before and after it) and note; each left out stays. An unknown plan (a holiday's
  // too) answers before a start date that is no date.
  app.put('/api/plans/:id', async (req, res) => {
    const em = requestEm()
    const id = Number(req.params.id)
    if (!(await plansOf(em)).some((plan) => plan.id === id)) return res.status(404).json({ error: t().training.noSuchPlan })
    const startsOn: unknown = req.body?.startsOn ?? undefined
    if (startsOn !== undefined && !isDate(startsOn)) return res.status(400).json({ error: t().training.planStart })
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : undefined
    const plan = await changePlan(em, id, { startsOn, note })
    if ('refused' in plan) return refuse(res, plan)
    res.json(plan)
  })

  // Only the last plan, and never the only one: the one before it then goes on again.
  app.delete('/api/plans/:id', async (req, res) => {
    const deleted = await deletePlan(requestEm(), Number(req.params.id))
    if (deleted !== 'deleted') return refuse(res, deleted)
    res.status(204).end()
  })

  app.get('/api/holidays', async (_req, res) => {
    res.json(await holidaysOf(requestEm()))
  })

  // A new holiday, overlapping no other, as a copy of the usual plan of its first day.
  app.post('/api/holidays', async (req, res) => {
    const holiday = holidayOf(req.body)
    if ('problem' in holiday) return res.status(400).json({ error: holiday.problem })
    const added = await addHoliday(requestEm(), holiday)
    if ('refused' in added) return refuse(res, added)
    res.status(201).json(added)
  })

  // The whole holiday: its dates (any, past ones too), note and equipment (left out: as it was). An unknown holiday answers before dates that are none.
  app.put('/api/holidays/:id', async (req, res) => {
    const em = requestEm()
    const id = Number(req.params.id)
    if (!(await holidaysOf(em)).some((holiday) => holiday.id === id)) return res.status(404).json({ error: t().training.noSuchHoliday })
    const holiday = holidayOf(req.body)
    if ('problem' in holiday) return res.status(400).json({ error: holiday.problem })
    const changed = await changeHoliday(em, id, holiday)
    if ('refused' in changed) return refuse(res, changed)
    res.json(changed)
  })

  // Only while it has not ended (its last day included): its days then follow the usual plan again.
  app.delete('/api/holidays/:id', async (req, res) => {
    const deleted = await deleteHoliday(requestEm(), Number(req.params.id), localDate())
    if (deleted !== 'deleted') return refuse(res, deleted)
    res.status(204).end()
  })

  // An exercise the holiday keeps apart (PUT) or no longer (DELETE); asked again, nothing changes. Archived ones too.
  for (const [method, apart] of [
    ['put', true],
    ['delete', false],
  ] as const)
    app[method]('/api/holidays/:id/apart/:exerciseId', async (req, res) => {
      const kept = await keepApart(requestEm(), Number(req.params.id), Number(req.params.exerciseId), apart)
      if (kept !== 'kept') return refuse(res, kept)
      res.status(204).end()
    })

  // The entries of ?plan, else of the plan that applies today (a holiday's while one is on); by weekday, then their
  // order (entries from before positions, NULL, first, as SQLite sorted them), then id.
  app.get('/api/plan', async (req, res) => {
    const entries = await entriesOf(requestEm(), req.query.plan !== undefined ? { planId: Number(req.query.plan) } : { on: localDate() })
    if ('refused' in entries) return refuse(res, entries)
    res.json(entries.map(entryOf))
  })

  // Into planId (else the plan that applies today, a holiday's while one is on), at the end of its day. minutes left
  // out: none. apart is not taken: a holiday keeps an exercise apart, not an entry (/api/holidays/:id/apart).
  app.post('/api/plan', async (req, res) => {
    const problem = entryProblem(req.body)
    if (problem) return res.status(400).json({ error: problem })
    const { weekday, exerciseId, sets, reps, notes, optional } = req.body
    const minutes = req.body.minutes ?? null
    if (!isPlanMinutes(minutes)) return res.status(400).json({ error: t().training.planMinutes })
    const em = requestEm()
    const { planId } = req.body // an unknown plan answers before an unknown exercise
    if (planId !== undefined && !(await hasPlan(em, planId))) return res.status(404).json({ error: t().training.noSuchPlan })
    const fields = { weekday: Number(weekday), exerciseId: exerciseIdOf(exerciseId), sets, reps, notes, optional: !!optional, minutes }
    const added = await addEntry(em, planId !== undefined ? { planId: Number(planId) } : { on: localDate() }, fields)
    if ('refused' in added) return refuse(res, added)
    res.status(201).json({
      id: added.id,
      weekday,
      exerciseId,
      sets,
      reps,
      notes,
      optional,
      minutes,
      apart: added.apart,
    })
  })

  // Moved to another weekday, it goes to the end of that day. minutes left out: stay as they are. apart is not taken.
  // No entry of the person's (another's, a deleted one, no entry's id): 404, nothing written.
  app.put('/api/plan/:id', async (req, res) => {
    const problem = entryProblem(req.body)
    if (problem) return res.status(400).json({ error: problem })
    const id = Number(req.params.id)
    const { weekday, exerciseId, sets, reps, notes, optional, minutes } = req.body
    if (minutes !== undefined && !isPlanMinutes(minutes)) return res.status(400).json({ error: t().training.planMinutes })
    const fields = { weekday: Number(weekday), exerciseId: exerciseIdOf(exerciseId), sets, reps, notes, optional: !!optional, minutes }
    const after = await changeEntry(requestEm(), id, fields)
    if (!after) return res.status(404).json({ error: t().training.noSuchEntry })
    if ('refused' in after) return refuse(res, after)
    res.json({ id, weekday, exerciseId, sets, reps, notes, optional, minutes: after.minutes ?? null, apart: after.apart })
  })

  // The order of a day's entries: entryIds are all of them, first to last.
  app.put('/api/plans/:id/days/:weekday/order', async (req, res) => {
    const planId = Number(req.params.id)
    const weekday = Number(req.params.weekday)
    const em = requestEm()
    if (!(await hasPlan(em, planId))) return res.status(404).json({ error: t().training.noSuchPlan }) // before the list
    const ids: unknown = req.body?.entryIds
    if (!Array.isArray(ids)) return res.status(400).json({ error: t().training.order })
    const ordered = await orderDay(em, planId, weekday, ids)
    if (ordered !== 'ordered') return refuse(res, ordered)
    res.status(204).end()
  })

  // 204 also for no entry of the person's, as the training's other deletes: asked again, it is gone all the same.
  app.delete('/api/plan/:id', async (req, res) => {
    await deleteEntry(requestEm(), Number(req.params.id))
    res.status(204).end()
  })
}
