// The training plan: muscle groups, exercises (which groups they train, what Today asks per set, archived), the plans
// (each from a start date until the next one starts, with an optional note) and their weekly entries (sets and reps as
// free text like "5–6"). What was done is in log.ts.
// Through the ORM, as log.ts says: rows are written natively (insert, nativeUpdate, nativeDelete) and read with find.
import type { Express } from 'express'
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { addDays, isDate, localDate } from '../../shared/dates.ts'
import { requestEm } from '../platform/request-em.ts'
import { isSetting, isTimer, type Setting, type Timer } from '../../shared/training/rules.ts'
import { DayEffort, SetLog } from './log.ts'
import { pickSetting, syncLevelUps } from './setting.ts'
import { t } from '../../shared/i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { assertBindable, assertForeignIds, compareText, DayType, FlagType, RealType, rowId, storedAlike } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

/** A muscle group (Chest, Back & lats, …). */
export const MuscleGroup = defineEntity({
  name: 'MuscleGroup',
  tableName: 'muscle_groups',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    userId: owner, // the person's (owner.ts)
  },
  uniques: [{ name: 'muscle_groups_name_unique', properties: ['userId', 'name'] }],
  checks: [{ name: 'muscle_groups_name_check', expression: "name <> ''" }],
})

/** An exercise: the groups it trains (ExerciseGroup), what Today asks per set, and how its sets count as activity. */
export const Exercise = defineEntity({
  name: 'Exercise',
  tableName: 'exercises',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    measure: p.text().default('reps'), // what set_details.reps counts: 'reps' or 'seconds'
    archived: p.type(FlagType).default(0), // hidden from plan and pickers, history kept
    activityCode: p.text().nullable().default('02054'), // Compendium code its sets count as; NULL = not counted
    minutesPerSet: p.type(RealType).default(3), // incl. rest
    // What Today asks for per done set: just the count, its reps (or seconds, see measure), or those and the kg.
    track: p.text().default('sets'),
    // An easier variation each set ends with (pistols, then box pistols): its reps are noted per set too. NULL = none.
    easier: p.text().nullable(),
    // A held exercise that also counts reps in that time (side plank with hip dips): its sets note seconds and reps.
    countsReps: p.type(FlagType).default(0),
    // Its kg are added to body weight (weighted pull-ups, hangs, dips): sets also show as % of body weight.
    bodyweight: p.type(FlagType).default(0),
    ownEffort: p.type(FlagType).default(0), // its own effort (RPE) per day, apart from the rest of the day's training
    timer: p.text().nullable(), // the hang timer's settings as JSON (shared/training/rules.ts Timer); NULL = from the plan's reps
    setting: p.text().nullable(), // what makes it harder without kg, as JSON (shared/training/rules.ts Setting); NULL = none
    userId: owner, // the person's (owner.ts)
  },
  uniques: [{ name: 'exercises_name_unique', properties: ['userId', 'name'] }],
  checks: [
    { name: 'exercises_name_check', expression: "name <> ''" },
    { name: 'exercises_measure_check', expression: "measure IN ('reps', 'seconds')" },
    { name: 'exercises_minutes_per_set_check', expression: 'minutes_per_set >= 0' },
    { name: 'exercises_track_check', expression: "track IN ('sets', 'amount', 'weighted')" },
    { name: 'exercises_easier_check', expression: "easier <> ''" },
  ],
})

/** Which muscle groups an exercise trains. */
export const ExerciseGroup = defineEntity({
  name: 'ExerciseGroup',
  tableName: 'exercise_groups',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    groupId: () => p.manyToOne(MuscleGroup).mapToPk().fieldName('group_id').primary().deleteRule('cascade').updateRule('no action'),
  },
})

/** A plan applies from startsOn until the day before the next plan starts; the first one also to the days before it. */
export const Plan = defineEntity({
  name: 'Plan',
  tableName: 'plans',
  properties: {
    id: p.integer().primary().autoincrement(),
    startsOn: p.type(DayType), // YYYY-MM-DD
    note: p.text().default(''), // why it changed, optional
    userId: owner, // the person's (owner.ts)
  },
  uniques: [{ name: 'plans_starts_on_unique', properties: ['userId', 'startsOn'] }],
})

/** A plan repeats every week. sets and reps are free text such as "5–6" or "~10 min". */
export const PlanEntry = defineEntity({
  name: 'PlanEntry',
  tableName: 'plan_entries',
  properties: {
    id: p.integer().primary().autoincrement(),
    // Set for every entry (see ensurePlan); NULL only in databases from before plans, until their first start.
    planId: () => p.manyToOne(Plan).mapToPk().fieldName('plan_id').nullable().deleteRule('cascade').updateRule('no action'),
    weekday: p.integer(), // 1 = Monday
    position: p.integer().nullable(), // its place within the day (lowest first); entries from before it keep the order they were added in
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').deleteRule('cascade').updateRule('no action'),
    sets: p.text(),
    reps: p.text(),
    notes: p.text(),
    optional: p.type(FlagType),
    // Minutes the entry takes in all, as activity (a session's real length: bouldering 165 min on Thursday, 45 on
    // Tuesday). They count instead of the exercise's minutes per set: for the planned estimate of today, and for done
    // sets that day (minutes / the lower end of the sets, per set). NULL = sets × the exercise's minutes per set.
    minutes: p.type(RealType).nullable(),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [
    { name: 'plan_entries_plan', properties: ['planId', 'weekday'] },
    { name: 'plan_entries_user', properties: ['userId'] },
  ],
  checks: [
    { name: 'plan_entries_weekday_check', expression: 'weekday BETWEEN 1 AND 7' },
    { name: 'plan_entries_minutes_check', expression: 'minutes > 0' },
  ],
})

export const planTables = ['muscle_groups', 'exercises', 'exercise_groups', 'plans', 'plan_entries']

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

type PlanRow = { id: number; startsOn: string; note: string }

/** All plans, by start date. Read again each time (refresh): a plan changed in this request is shown as it is now. */
const plansByStart = async (em: EntityManager): Promise<PlanRow[]> =>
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

/** The plans oldest first, each with the day it ends (the day before the next one starts; null: still going). */
export async function plansOf(em: EntityManager) {
  const rows = await plansByStart(em)
  return rows.map((row, index) => ({
    id: row.id,
    startsOn: row.startsOn,
    endsOn: index + 1 < rows.length ? addDays(rows[index + 1].startsOn, -1) : null,
    note: row.note,
  }))
}

/** Only the timer's own fields are stored. */
const pickTimer = ({ work, reps, restRep, restSet }: Timer): Timer => ({ work, reps, restRep, restSet })

/** The links of an exercise to its groups, as given (the old ones go first). */
async function setExerciseGroups(em: EntityManager, exerciseId: number, groupIds: number[]) {
  await em.nativeDelete(ExerciseGroup, { exerciseId })
  for (const groupId of groupIds) {
    assertBindable(exerciseId, groupId)
    assertForeignIds(groupId)
    await em.insert(ExerciseGroup, { exerciseId, groupId })
  }
}

const groupIdsOf = async (em: EntityManager, exerciseId: number) =>
  (await em.find(ExerciseGroup, { exerciseId }, { orderBy: { groupId: 'asc' } })).map((link) => link.groupId)

/** An exercise as the API sends it. */
function exerciseOf(row: InferEntity<typeof Exercise>, groupIds: number[]) {
  return {
    id: row.id,
    name: row.name,
    groupIds,
    measure: row.measure,
    track: row.track,
    easier: row.easier ?? null,
    archived: row.archived === 1,
    bodyweight: row.bodyweight === 1,
    ownEffort: row.ownEffort === 1,
    timer: row.timer === null || row.timer === undefined ? null : (JSON.parse(String(row.timer)) as Timer),
    setting: row.setting === null || row.setting === undefined ? null : (JSON.parse(String(row.setting)) as Setting),
    countsReps: row.countsReps === 1,
  }
}

/** A plan entry as the API sends it (optional as true or false). */
const entryOf = (row: InferEntity<typeof PlanEntry>) => ({
  id: row.id,
  weekday: row.weekday,
  exerciseId: row.exerciseId,
  sets: row.sets,
  reps: row.reps,
  notes: row.notes,
  optional: row.optional === 1,
  minutes: row.minutes ?? null,
})

/** The entries of a plan's weekday (as Number() of what was sent; one no row can have: none, as SQLite found none). */
function entriesOfDay(em: EntityManager, planId: unknown, weekday: unknown) {
  const plan = rowId(planId)
  const day = rowId(weekday)
  return plan === undefined || day === undefined ? Promise.resolve([]) : em.find(PlanEntry, { planId: plan, weekday: day })
}

/** The place after the last entry of a day. */
const endOfDay = async (em: EntityManager, planId: unknown, weekday: unknown) =>
  Math.max(0, ...(await entriesOfDay(em, planId, weekday)).map((entry) => entry.position ?? 0)) + 1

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
    assertBindable(name, id)
    const row = rowId(id) // one no row can have changes nothing, as SQLite found nothing
    if (row !== undefined) await requestEm().nativeUpdate(MuscleGroup, { id: row }, { name })
    res.json({ id, name })
  })

  app.delete('/api/groups/:id', async (req, res) => {
    const id = rowId(req.params.id)
    if (id !== undefined) await requestEm().nativeDelete(MuscleGroup, { id })
    res.status(204).end()
  })

  const tracks = ['sets', 'amount', 'weighted']

  app.get('/api/exercises', async (_req, res) => {
    const em = requestEm()
    const exercises = await em.find(Exercise, {}, { orderBy: { id: 'asc' } })
    const links = await em.find(ExerciseGroup, {}, { orderBy: { groupId: 'asc', exerciseId: 'asc' } })
    res.json(
      exercises.map((exercise) =>
        exerciseOf(
          exercise,
          links.filter((link) => link.exerciseId === exercise.id).map((link) => link.groupId),
        ),
      ),
    )
  })

  // Not in one transaction, as before: groups that can't be linked leave the exercise without them.
  app.post('/api/exercises', async (req, res) => {
    const { name, groupIds } = req.body
    assertBindable(name)
    const em = requestEm()
    const id = Number(await em.insert(Exercise, { name }))
    await setExerciseGroups(em, id, groupIds)
    res.status(201).json(exerciseOf((await em.findOne(Exercise, { id }))!, groupIds))
  })

  // A new exercise like an existing one under another name: its groups, what Today asks per set, the easier
  // variation, the activity it counts as and its minutes, % of body weight, own effort, timer, what its setting is
  // called and whether it counts reps in the time. Not its plan entries, logged sets, setting values or milestones.
  app.post('/api/exercises/:id/copy', async (req, res) => {
    const from = rowId(req.params.id)
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
    if (!name) return res.status(400).json({ error: t().training.copyName })
    const em = requestEm()
    const original = from === undefined ? null : await em.findOne(Exercise, { id: from })
    if (!original) return res.status(404).json({ error: t().training.noSuchExercise })
    const id = await em.transactional(async (em) => {
      const { measure, track, easier, activityCode, minutesPerSet, bodyweight, ownEffort, timer, setting, countsReps } = original
      const id = Number(
        await em.insert(Exercise, { name, measure, track, easier, activityCode, minutesPerSet, bodyweight, ownEffort, timer, setting, countsReps }),
      )
      await setExerciseGroups(em, id, await groupIdsOf(em, original.id))
      return id
    })
    res.status(201).json(exerciseOf((await em.findOne(Exercise, { id }))!, await groupIdsOf(em, id)))
  })

  app.put('/api/exercises/:id', async (req, res) => {
    const id = Number(req.params.id)
    const { name, groupIds, measure, archived } = req.body
    if (req.body.track !== undefined && !tracks.includes(req.body.track)) return res.status(400).json({ error: `track must be one of ${tracks.join(', ')}.` })
    if (req.body.easier !== undefined && req.body.easier !== null && typeof req.body.easier !== 'string')
      return res.status(400).json({ error: 'easier must be a name or null.' })
    for (const flag of ['bodyweight', 'ownEffort', 'countsReps'])
      if (req.body[flag] !== undefined && typeof req.body[flag] !== 'boolean') return res.status(400).json({ error: `${flag} is true or false.` })
    if (req.body.timer !== undefined && req.body.timer !== null && !isTimer(req.body.timer)) return res.status(400).json({ error: t().training.timer })
    if (req.body.setting !== undefined && req.body.setting !== null && !isSetting(req.body.setting))
      return res.status(400).json({ error: t().training.setting })
    assertBindable(name, measure) // (the rest are checked above, or made here)
    // Left out: stays as it is. A blank easier variation is none.
    const given = (field: string) => req.body[field] !== undefined
    const flag = (field: string) => (req.body[field] ? 1 : 0)
    // One transaction: a refused part (a group deleted meanwhile) leaves the exercise as it was, name and groups.
    const exercise = await requestEm().transactional(async (em) => {
      const row = rowId(id)
      const changed =
        row !== undefined &&
        (await em.nativeUpdate(
          Exercise,
          { id: row },
          {
            name,
            measure,
            ...(given('track') ? { track: req.body.track } : {}),
            ...(given('easier') ? { easier: req.body.easier?.trim() || null } : {}),
            archived: archived ? 1 : 0,
            ...(given('bodyweight') ? { bodyweight: flag('bodyweight') } : {}),
            ...(given('ownEffort') ? { ownEffort: flag('ownEffort') } : {}),
            ...(given('timer') ? { timer: req.body.timer ? JSON.stringify(pickTimer(req.body.timer)) : null } : {}),
            ...(given('setting') ? { setting: req.body.setting ? JSON.stringify(pickSetting(req.body.setting)) : null } : {}),
            ...(given('countsReps') ? { countsReps: flag('countsReps') } : {}),
          },
        ))
      if (!changed) return undefined
      const exercise = exerciseOf((await em.findOne(Exercise, { id: row }))!, groupIds) // as it is now: first read here
      await setExerciseGroups(em, row, groupIds)
      if (req.body.setting !== undefined) await syncLevelUps(em, row) // renamed, turned around or removed: its level-ups follow
      // An archived exercise leaves the plan of today and later ones; earlier plans and its logged sets keep it.
      if (archived) {
        const today = localDate()
        const plans = await plansByStart(em)
        const from = [planIdIn(plans, today), ...plans.filter((plan) => compareText(plan.startsOn, today) > 0).map((plan) => plan.id)]
        await em.nativeDelete(PlanEntry, { exerciseId: row, planId: { $in: from } })
      }
      return exercise
    })
    if (!exercise) return res.status(404).json({ error: t().training.noSuchExercise })
    res.json(exercise)
  })

  // Its groups, plan entries and logged sets go with it (ON DELETE CASCADE).
  app.delete('/api/exercises/:id', async (req, res) => {
    const id = rowId(req.params.id) // one no row can have deletes nothing, as SQLite found nothing
    if (id !== undefined)
      await requestEm().transactional(async (em) => {
        await em.nativeDelete(DayEffort, { exerciseId: id }) // its own effort (0 is the rest's)
        await em.nativeDelete(Exercise, { id })
      })
    res.status(204).end()
  })

  const planExists = async (em: EntityManager, id: unknown) => {
    const plan = rowId(id)
    return plan !== undefined && !!(await em.findOne(Plan, { id: plan }))
  }

  app.get('/api/plans', async (_req, res) => {
    res.json(await plansOf(requestEm()))
  })

  // A new plan starts after the last one, as a copy of its entries, so only what changes needs editing.
  app.post('/api/plans', async (req, res) => {
    const { startsOn } = req.body ?? {}
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : ''
    if (!isDate(startsOn)) return res.status(400).json({ error: t().training.planStart })
    const em = requestEm()
    const plans = await plansOf(em)
    const last = plans[plans.length - 1]
    if (startsOn <= last.startsOn)
      return res.status(409).json({
        error: t().training.planAfterLast(last.startsOn),
      })
    const id = await em.transactional(async (em) => {
      const id = Number(await em.insert(Plan, { startsOn, note }))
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
    res.status(201).json((await plansOf(em)).find((plan) => plan.id === id))
  })

  // Its start date (between the plans before and after it) and note.
  app.put('/api/plans/:id', async (req, res) => {
    const em = requestEm()
    const plans = await plansOf(em)
    const index = plans.findIndex((plan) => plan.id === Number(req.params.id))
    if (index < 0) return res.status(404).json({ error: t().training.noSuchPlan })
    const plan = plans[index]
    const startsOn = req.body?.startsOn ?? plan.startsOn
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : plan.note
    if (!isDate(startsOn)) return res.status(400).json({ error: t().training.planStart })
    const before = plans[index - 1]
    const after = plans[index + 1]
    if ((before && startsOn <= before.startsOn) || (after && startsOn >= after.startsOn))
      return res.status(409).json({
        error: t().training.planBetween,
      })
    await em.nativeUpdate(Plan, { id: plan.id }, { startsOn, note })
    res.json((await plansOf(em))[index])
  })

  // Only the last plan, and never the only one: the one before it then goes on again.
  app.delete('/api/plans/:id', async (req, res) => {
    const plans = await plansOf(requestEm())
    const last = plans[plans.length - 1]
    if (!plans.some((plan) => plan.id === Number(req.params.id))) return res.status(404).json({ error: t().training.noSuchPlan })
    if (plans.length === 1 || last.id !== Number(req.params.id))
      return res.status(409).json({
        error: t().training.onlyLastPlan,
      })
    await requestEm().transactional(async (em) => {
      await em.nativeDelete(PlanEntry, { planId: last.id })
      await em.nativeDelete(Plan, { id: last.id })
    })
    res.status(204).end()
  })

  // The entries of ?plan, else of the plan that applies today; by weekday, then their order (entries from before
  // positions, NULL, first, as SQLite sorted them), then id.
  app.get('/api/plan', async (req, res) => {
    const em = requestEm()
    if (req.query.plan !== undefined && !(await planExists(em, Number(req.query.plan)))) return res.status(404).json({ error: t().training.noSuchPlan })
    const planId = req.query.plan !== undefined ? Number(req.query.plan) : await planIdOn(em, localDate())
    const rows = await em.find(PlanEntry, { planId }, { orderBy: { weekday: 'asc', position: 'asc nulls first', id: 'asc' } })
    res.json(rows.map(entryOf))
  })

  // Into planId (else the plan that applies today), at the end of its day. minutes left out: none.
  app.post('/api/plan', async (req, res) => {
    const problem = entryProblem(req.body)
    if (problem) return res.status(400).json({ error: problem })
    const { weekday, exerciseId, sets, reps, notes, optional } = req.body
    const minutes = req.body.minutes ?? null
    if (!isPlanMinutes(minutes)) return res.status(400).json({ error: t().training.planMinutes })
    const em = requestEm()
    if (req.body.planId !== undefined && !(await planExists(em, Number(req.body.planId)))) return res.status(404).json({ error: t().training.noSuchPlan })
    const planId = req.body.planId ?? (await planIdOn(em, localDate()))
    const position = await endOfDay(em, Number(planId), Number(weekday))
    assertBindable(planId, weekday, position, exerciseId, sets, reps, notes)
    assertForeignIds(exerciseId)
    if (!storedAlike(weekday)) return res.status(400).json({ error: weekdayError })
    const id = Number(await em.insert(PlanEntry, { planId, weekday, position, exerciseId, sets, reps, notes, optional: optional ? 1 : 0, minutes }))
    res.status(201).json({
      id,
      weekday,
      exerciseId,
      sets,
      reps,
      notes,
      optional,
      minutes,
    })
  })

  // Moved to another weekday, it goes to the end of that day. minutes left out: stay as they are.
  app.put('/api/plan/:id', async (req, res) => {
    const problem = entryProblem(req.body)
    if (problem) return res.status(400).json({ error: problem })
    const id = Number(req.params.id)
    const { weekday, exerciseId, sets, reps, notes, optional, minutes } = req.body
    if (minutes !== undefined && !isPlanMinutes(minutes)) return res.status(400).json({ error: t().training.planMinutes })
    const em = requestEm()
    const row = rowId(id) // one no row can have changes nothing, as SQLite found nothing
    const before = row === undefined ? null : await em.findOne(PlanEntry, { id: row })
    const moved = before && Number(before.weekday) !== Number(weekday)
    const position = moved ? await endOfDay(em, Number(before.planId), Number(weekday)) : null
    assertBindable(weekday, exerciseId, sets, reps, notes)
    if (row !== undefined) {
      assertForeignIds(exerciseId)
      if (!storedAlike(weekday)) return res.status(400).json({ error: weekdayError })
      await em.nativeUpdate(
        PlanEntry,
        { id: row },
        {
          weekday,
          exerciseId,
          sets,
          reps,
          notes,
          optional: optional ? 1 : 0,
          ...(minutes !== undefined ? { minutes } : {}),
          ...(moved ? { position } : {}),
        },
      )
    }
    const after = row === undefined ? null : await em.findOne(PlanEntry, { id: row }, { refresh: true })
    res.json({ id, weekday, exerciseId, sets, reps, notes, optional, minutes: after?.minutes ?? minutes ?? null })
  })

  // The order of a day's entries: entryIds are all of them, first to last.
  app.put('/api/plans/:id/days/:weekday/order', async (req, res) => {
    const planId = Number(req.params.id)
    const weekday = Number(req.params.weekday)
    const em = requestEm()
    if (!(await planExists(em, planId))) return res.status(404).json({ error: t().training.noSuchPlan })
    const ids: unknown = req.body?.entryIds
    const day = (await entriesOfDay(em, planId, weekday)).map((entry) => entry.id)
    if (!Array.isArray(ids) || ids.length !== day.length || new Set(ids).size !== ids.length || !ids.every((id) => day.includes(id)))
      return res.status(400).json({ error: t().training.order })
    await em.transactional(async (em) => {
      for (const [index, id] of ids.entries()) await em.nativeUpdate(PlanEntry, { id }, { position: index + 1 })
    })
    res.status(204).end()
  })

  app.delete('/api/plan/:id', async (req, res) => {
    const id = rowId(req.params.id)
    if (id !== undefined) await requestEm().nativeDelete(PlanEntry, { id })
    res.status(204).end()
  })
}
