// The training log: per date the sets done of each exercise, the reps/kg of single done sets (set details), planned
// exercises skipped on purpose and the day's note; read back as the Training day, the week's sets per muscle group,
// the history, an exercise's sessions, the CSV, and what "From training" is worked out from (trainingSources).
// Also the effort of a day (session RPE 1–10): one for the exercises with their own (bouldering), one for the rest.
// The rules of a set are in shared/training/rules.ts, shared with the client.
//
// Through the ORM (orm.ts). Rows are written with insert, upsert, nativeUpdate and nativeDelete, never by changing a
// loaded entity, and read with find: an entity found again in the same EntityManager after its row changed keeps the
// values it had where the column became NULL (MikroORM merges only what isn't NULL), so a request never reads a row
// again after changing it. Joins and sums are worked out in TypeScript from the rows (no bigint sums as strings, no
// NULL ordering); text is ordered by the database or by compareText, as SQL did.
import type { Express, Response } from 'express'
import type { EntityManager, FilterQuery, InferEntity } from '@mikro-orm/core'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { csvField } from '../platform/csv.ts'
import { requestEm } from '../platform/request-em.ts'
import { unitsOf } from '../settings/index.ts'
import { weightUnit } from '../../shared/units.ts'
import { addDays, isDate, weekdayOf, weekOf } from '../../shared/dates.ts'
import { loadWeightLog, type WeightLog } from '../body/weight.ts'
import type { TrainingSource } from '../../shared/activities/from-training.ts'
import { ExerciseGroup, MuscleGroup, PlanEntry, planIdIn, planIdOn, plansOf } from './plan.ts'
import { recordBefore } from './records.ts'
import { settingOn } from './setting.ts'
import { detailsWithin, isKg, isReps, setRange, withSetDetail, type SetDetail as Detail, type Setting } from '../../shared/training/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { asParameter, assertBindable, assertForeignIds, compareText, DayType, groupBy, plainRows, RealType, rowId, storedAlike } from '../platform/orm-types.ts'
import { Exercise } from './plan.ts'
import { owner, userOf } from '../platform/owner.ts'

/** The sets done of an exercise on a date. */
export const SetLog = defineEntity({
  name: 'SetLog',
  tableName: 'set_logs',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    setsDone: p.integer(),
  },
})

/** Optional reps/weight of single done sets. Removed with their day's log entry (SetLog). */
export const SetDetail = defineEntity({
  name: 'SetDetail',
  tableName: 'set_details',
  properties: {
    // [user id, date, exercise id]: the SetLog it belongs to (its columns user_id, date and exercise_id), the person's own.
    setLog: () => p.manyToOne(SetLog).mapToPk().fieldNames('user_id', 'date', 'exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    setNumber: p.integer().primary(), // 1 = first set of that exercise on that date
    reps: p.integer().nullable(), // or seconds, see exercises.measure
    weightKg: p.type(RealType).nullable(),
    easierReps: p.integer().nullable(), // reps (or seconds) of the exercise's easier variation in that set
    timedReps: p.integer().nullable(), // reps done within the set's seconds (exercises that count them)
    userId: owner, // the person's (owner.ts); the same column as setLog's first
  },
})

/** Planned exercises left out on purpose on one date. */
export const SkippedExercise = defineEntity({
  name: 'SkippedExercise',
  tableName: 'skipped_exercises',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(),
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
  },
})

export const DayNote = defineEntity({
  name: 'DayNote',
  tableName: 'day_notes',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD
    note: p.text(),
  },
})

/**
 * How hard a day's training felt (session RPE, 1–10): per exercise with its own effort (exercises.own_effort, e.g.
 * bouldering), and exercise id 0 for all the others together. No foreign key (0 is no exercise): plan.ts removes
 * them with their exercise.
 */
export const DayEffort = defineEntity({
  name: 'DayEffort',
  tableName: 'day_efforts',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD
    exerciseId: p.integer().primary(), // 0 = the exercises without an effort of their own
    rpe: p.integer(),
  },
  checks: [{ name: 'day_efforts_rpe_check', expression: 'rpe BETWEEN 1 AND 10' }],
})

export const logTables = ['set_logs', 'set_details', 'skipped_exercises', 'day_notes', 'day_efforts']

export type Effort = { exerciseId: number; rpe: number }

async function effortsOn(em: EntityManager, date: string): Promise<Effort[]> {
  const rows = await em.find(DayEffort, { date }, { orderBy: { exerciseId: 'asc' } })
  return rows.map(({ exerciseId, rpe }) => ({ exerciseId, rpe }))
}

/** The effort that applies to an exercise on a date: its own, or the one of the rest. Null when none was given. */
async function effortOf(em: EntityManager, date: string, exerciseId: number) {
  const id = rowId(exerciseId)
  const exercise = id === undefined ? null : await em.findOne(Exercise, { id })
  if (!exercise) return null
  const effort = await em.findOne(DayEffort, { date, exerciseId: exercise.ownEffort === 1 ? exercise.id : 0 })
  return effort ? Number(effort.rpe) : null
}

/** Body weight on a date (the 7-day average, else the last one before), for % of body weight; null before any. */
export const bodyKgOn = (weights: WeightLog, date: string) => weights.current(date)?.kg ?? null

/** A set detail as the API sends it. */
const detailOf = (row: InferEntity<typeof SetDetail>): Detail => ({
  setNumber: row.setNumber,
  reps: row.reps ?? null,
  weightKg: row.weightKg ?? null,
  easierReps: row.easierReps ?? null,
  timedReps: row.timedReps ?? null,
})

/**
 * The set details of one exercise (on dates before `before`, if given). Each condition on a column of the key of
 * several columns in a $and of its own: MikroORM reads { setLog: { date: { $lt }, exerciseId } } as the key
 * (user_id, date, exercise_id) = (…), without the $lt. (The person's: the owner filter.)
 */
export function setDetailsOf(em: EntityManager, exerciseId: number, before?: string) {
  // (Its type says a tuple, but MikroORM takes a condition on the columns of the key.)
  const on = (columns: object) => ({ setLog: columns }) as FilterQuery<InferEntity<typeof SetDetail>>
  // Plain rows, not entities (setLog still the tuple): read for every exercise of a day, a few hundred rows each.
  // (SetDetail's own type is too deep for plainRows' to infer.)
  return plainRows<InferEntity<typeof SetDetail>>(em, SetDetail as never, {
    $and: [on({ exerciseId }), ...(before === undefined ? [] : [on({ date: { $lt: before } })])],
  })
}

/** Reps/weight of the done sets of one exercise on one date. */
async function setDetails(em: EntityManager, date: string, exerciseId: number) {
  const id = rowId(exerciseId) // a :exerciseId no row can have: none, as SQLite found none
  if (id === undefined) return []
  return (await em.find(SetDetail, { setLog: [userOf(em), date, id] }, { orderBy: { setNumber: 'asc' } })).map(detailOf)
}

async function setsDoneOn(em: EntityManager, date: string, exerciseId: number) {
  const id = rowId(exerciseId)
  const log = id === undefined ? null : await em.findOne(SetLog, { date, exerciseId: id })
  return Number(log?.setsDone ?? 0)
}

/** Stores the details of one exercise on one date as the rules left them (only the sets that changed are written). */
async function storeDetails(em: EntityManager, date: string, exerciseId: number, before: Detail[], after: Detail[]) {
  for (const old of before)
    if (!after.some((d) => d.setNumber === old.setNumber))
      await em.nativeDelete(SetDetail, { setLog: [userOf(em), date, exerciseId], setNumber: old.setNumber })
  for (const detail of after) {
    const old = before.find((d) => d.setNumber === detail.setNumber)
    const changed = (['reps', 'weightKg', 'easierReps', 'timedReps'] as const).some((value) => old?.[value] !== detail[value])
    if (changed)
      await em.upsert(SetDetail, {
        setLog: [userOf(em), date, exerciseId],
        setNumber: detail.setNumber,
        reps: detail.reps,
        weightKg: detail.weightKg,
        easierReps: detail.easierReps,
        timedReps: detail.timedReps,
      })
  }
}

/** The last session before date with reps or weight noted, to repeat or beat: also its effort, body weight and setting. */
async function previousSession(em: EntityManager, weights: WeightLog, date: string, exerciseId: number) {
  const dates = (await setDetailsOf(em, exerciseId, date)).map((row) => String(row.setLog[1]))
  if (!dates.length) return null
  const previous = dates.reduce((max, d) => (compareText(d, max) > 0 ? d : max)) // max(date)
  return {
    date: previous,
    details: await setDetails(em, previous, exerciseId),
    rpe: await effortOf(em, previous, exerciseId),
    bodyKg: bodyKgOn(weights, previous),
    setting: (await settingOn(em, exerciseId, previous))?.value ?? null,
  }
}

/** An entry of the Training day before its details: a plan entry, or an extra. */
type DayRow = {
  exerciseId: number
  name: string
  sets: string
  reps: string
  notes: string
  optional: number
  setsDone: number
  extra: number
  skipped: number
}

/**
 * The Training day: entries of the weekday in the plan that applies on date (with sets done, skipped), extras,
 * details, the setting that day (and since when), last time, record, note.
 */
export async function trainingDay(em: EntityManager, date: string) {
  const planId = await planIdOn(em, date)
  // In the day's order; entries from before positions (NULL) first, as SQLite sorts NULLs.
  const entries = await em.find(PlanEntry, { planId, weekday: weekdayOf(date) }, { orderBy: { position: 'asc nulls first', id: 'asc' } })
  const logs = await em.find(SetLog, { date })
  const setsDone = new Map(logs.map((log) => [log.exerciseId, log.setsDone]))
  const skipped = new Set((await em.find(SkippedExercise, { date })).map((row) => row.exerciseId))
  const planned = new Set(entries.map((entry) => entry.exerciseId))
  // Extras: exercises added to just this date, and logged sets of exercises no longer planned on this weekday; by name.
  const extraIds = logs.filter((log) => !planned.has(log.exerciseId)).map((log) => log.exerciseId)
  const exercises = await em.find(Exercise, { id: { $in: [...planned, ...extraIds] } }, { orderBy: { name: 'asc' } })
  const exercise = new Map(exercises.map((e) => [e.id, e]))
  const rows: DayRow[] = [
    ...entries
      .filter((entry) => exercise.has(entry.exerciseId))
      .map((entry) => ({
        exerciseId: entry.exerciseId,
        name: exercise.get(entry.exerciseId)!.name,
        sets: entry.sets,
        reps: entry.reps,
        notes: entry.notes,
        optional: entry.optional,
        setsDone: setsDone.get(entry.exerciseId) ?? 0,
        extra: 0,
        skipped: skipped.has(entry.exerciseId) ? 1 : 0,
      })),
    ...exercises
      .filter((e) => extraIds.includes(e.id))
      .map((e) => ({ exerciseId: e.id, name: e.name, sets: '', reps: '', notes: '', optional: 0, setsDone: setsDone.get(e.id)!, extra: 1, skipped: 0 })),
  ]
  const note = (await em.findOne(DayNote, { date }))?.note ?? ''
  const weights = await loadWeightLog(em)
  const dayEntries = []
  for (const row of rows) {
    const best = await recordBefore(em, row.exerciseId, date) // the personal record to beat
    dayEntries.push({
      ...row,
      optional: row.optional === 1,
      extra: row.extra === 1,
      skipped: row.skipped === 1,
      details: await setDetails(em, date, row.exerciseId),
      setting: await settingOn(em, row.exerciseId, date),
      previous: await previousSession(em, weights, date, row.exerciseId),
      best: best && { ...best, bodyKg: bodyKgOn(weights, best.date) },
    })
  }
  return { date, entries: dayEntries, note, efforts: await effortsOn(em, date), bodyKg: bodyKgOn(weights, date) }
}

/** Sets done of an exercise on a date (an extra when it isn't planned then); details of sets taken back go. */
export async function setSetsDone(em: EntityManager, date: string, exerciseId: number, setsDone: number) {
  assertBindable(date, exerciseId, setsDone)
  assertForeignIds(exerciseId)
  await em.upsert(SetLog, { date, exerciseId: asParameter(exerciseId)!, setsDone }) // NaN: refused by the NOT NULL, as before
  const before = await setDetails(em, date, exerciseId)
  await storeDetails(em, date, exerciseId, before, detailsWithin(before, setsDone))
}

/** Notes reps/kg (and easier reps, reps in the time) of one set (all null removes them); false for values a set can't hold. */
export async function noteSet(
  em: EntityManager,
  date: string,
  exerciseId: number,
  setNumber: number,
  { reps = null, weightKg = null, easierReps = null, timedReps = null }: Record<string, unknown>,
) {
  if (!isReps(reps) || !isKg(weightKg) || !isReps(easierReps) || !isReps(timedReps)) return false
  const before = await setDetails(em, date, exerciseId)
  const detail = { setNumber, reps, weightKg, easierReps, timedReps }
  await storeDetails(em, date, exerciseId, before, withSetDetail(before, await setsDoneOn(em, date, exerciseId), detail))
  return true
}

/**
 * The muscle groups of each exercise (exercise id → group ids, by group id). Plain rows, not entities: read for every
 * week of the history, and entities with a key of three columns take their time.
 */
async function groupsByExercise(em: EntityManager) {
  const groups = new Map<number, number[]>()
  const links = await plainRows(em, ExerciseGroup, {}, { fields: ['exerciseId', 'groupId'], orderBy: { groupId: 'asc', exerciseId: 'asc' } })
  for (const link of links) groups.set(link.exerciseId, [...(groups.get(link.exerciseId) ?? []), link.groupId])
  return groups
}

/** Per muscle group: sets of required, not skipped plan entries from..end that are not done yet (each day's plan). */
async function setsStillPlanned(em: EntityManager, from: string, end: string) {
  const groupsOf = await groupsByExercise(em)
  const plans = await plansOf(em)
  const planned = new Map<number, number>()
  for (let date = from; date <= end; date = addDays(date, 1)) {
    const entries = await em.find(PlanEntry, { planId: planIdIn(plans, date), weekday: weekdayOf(date), optional: 0 })
    if (!entries.length) continue
    const done = new Map((await em.find(SetLog, { date })).map((log) => [log.exerciseId, log.setsDone]))
    const skipped = new Set((await em.find(SkippedExercise, { date })).map((row) => row.exerciseId))
    for (const entry of entries) {
      if (skipped.has(entry.exerciseId)) continue
      const left = Math.max(0, setRange(String(entry.sets)).min - Number(done.get(entry.exerciseId) ?? 0))
      for (const groupId of groupsOf.get(entry.exerciseId) ?? []) planned.set(groupId, (planned.get(groupId) ?? 0) + left)
    }
  }
  return planned
}

/** Sets done per muscle group start..end (every group, by id; 0 without any). */
async function groupTotals(em: EntityManager, start: string, end: string) {
  const groups = await em.find(MuscleGroup, {}, { orderBy: { id: 'asc' } })
  const groupsOf = await groupsByExercise(em)
  const totals = new Map<number, number>()
  for (const log of await plainRows(em, SetLog, { date: { $gte: start, $lte: end } }, { fields: ['exerciseId', 'setsDone'] }))
    for (const groupId of groupsOf.get(log.exerciseId) ?? []) totals.set(groupId, (totals.get(groupId) ?? 0) + log.setsDone)
  return groups.map(({ id, name }) => ({ id, name, setsDone: totals.get(id) ?? 0 }))
}

/** The week of date: sets per muscle group, and those still planned from `from` (the viewer's today) on. */
export async function trainingWeek(em: EntityManager, date: string, from: string) {
  const { start, end } = weekOf(date)
  const planned = await setsStillPlanned(em, from > start ? from : start, end)
  return { start, end, groups: (await groupTotals(em, start, end)).map((g) => ({ ...g, setsPlanned: planned.get(g.id) ?? 0 })) }
}

/** The given number of weeks up to the one containing date (oldest first) and the training days in them. */
export async function trainingHistory(em: EntityManager, date: string, weekCount: number) {
  const weeks = []
  for (let back = weekCount - 1; back >= 0; back--) {
    const { start, end } = weekOf(addDays(date, -7 * back))
    weeks.push({ start, end, groups: await groupTotals(em, start, end) })
  }
  // Sets done per date, oldest first; days with none left out.
  const range = { date: { $gte: weeks[0].start, $lte: weeks[weeks.length - 1].end } }
  const logs = await plainRows(em, SetLog, range, { fields: ['date', 'setsDone'], orderBy: { date: 'asc' } })
  const totals = new Map<string, number>()
  for (const log of logs) totals.set(log.date, (totals.get(log.date) ?? 0) + log.setsDone)
  const days = [...totals].filter(([, setsDone]) => setsDone > 0)
  const efforts = await em.find(DayEffort, { date: { $in: days.map(([day]) => day) } }, { orderBy: { exerciseId: 'asc' } })
  const trainingDays = days.map(([day, setsDone]) => ({
    date: day,
    setsDone,
    efforts: efforts.filter((effort) => effort.date === day).map(({ exerciseId, rpe }): Effort => ({ exerciseId, rpe })),
  }))
  return { weeks, trainingDays }
}

/**
 * Every exercise that counts as an activity (active ones, and archived ones with sets on date), with the date's sets
 * done and whether it was skipped: what "From training" is worked out from (activities/from-training.ts).
 */
export async function trainingSources(em: EntityManager, date: string): Promise<TrainingSource[]> {
  return (await trainingSourcesFrom(em, date, date))(date)
}

/** trainingSources of every date from..to, read at once (the day energy of a range): date → its sources. */
export async function trainingSourcesFrom(em: EntityManager, from: string, to: string): Promise<(date: string) => TrainingSource[]> {
  const exercises = await em.find(Exercise, { activityCode: { $ne: null } }, { orderBy: { id: 'asc' } })
  const range = { date: { $gte: from, $lte: to } }
  const logs = groupBy(await em.find(SetLog, range), (log) => log.date)
  const skips = groupBy(await em.find(SkippedExercise, range), (row) => row.date)
  const plans = await plansOf(em)
  const planIds = [...new Set(datesFrom(from, to).map((date) => planIdIn(plans, date)))].filter((id) => id !== undefined)
  // Each plan's entries by weekday, in the day's order (entries from before positions first, as SQLite sorts NULLs).
  const entries = groupBy(
    await em.find(PlanEntry, { planId: { $in: planIds } }, { orderBy: { position: 'asc nulls first', id: 'asc' } }),
    (entry) => `${entry.planId} ${entry.weekday}`,
  )
  return (date) =>
    sourcesOf(
      exercises,
      new Map((logs.get(date) ?? []).map((log) => [log.exerciseId, log.setsDone])),
      new Set((skips.get(date) ?? []).map((row) => row.exerciseId)),
      entries.get(`${planIdIn(plans, date)} ${weekdayOf(date)}`) ?? [],
    )
}

/** The dates from..to, both included (none when to is before from). */
function datesFrom(from: string, to: string) {
  const dates = []
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date)
  return dates
}

/**
 * The sources from the exercises with an activity (by id), a date's sets done, skipped exercises and the entries of
 * its plan on its weekday (an exercise planned twice that day: its first entry).
 */
function sourcesOf(
  exercises: InferEntity<typeof Exercise>[],
  done: Map<number, number>,
  skipped: Set<number>,
  entries: InferEntity<typeof PlanEntry>[],
): TrainingSource[] {
  return exercises
    .filter((e) => e.archived === 0 || (done.get(e.id) ?? 0) > 0)
    .map((e) => {
      const entry = entries.find((entry) => entry.exerciseId === e.id)
      return {
        exerciseId: e.id,
        name: e.name,
        code: e.activityCode!,
        minutesPerSet: e.minutesPerSet,
        setsDone: done.get(e.id) ?? 0,
        skipped: skipped.has(e.id),
        plan: entry ? { sets: entry.sets, minutes: entry.minutes ?? null, optional: entry.optional === 1 } : null,
      }
    })
}

/** One row per done set, for spreadsheets: by date, then exercise name. */
async function setsCsv(em: EntityManager) {
  const exercises = new Map((await em.find(Exercise, {})).map((e) => [e.id, e]))
  const groupNames = new Map((await em.find(MuscleGroup, {})).map((g) => [g.id, g.name]))
  const groupsOf = await groupsByExercise(em)
  const logs = (await em.find(SetLog, { setsDone: { $gt: 0 } }))
    .filter((log) => exercises.has(log.exerciseId))
    .map((log) => {
      const { name, easier, setting } = exercises.get(log.exerciseId)!
      return { date: log.date, exerciseId: log.exerciseId, name, easier, setting, setsDone: log.setsDone }
    })
    .sort((a, b) => compareText(a.date, b.date) || compareText(a.name, b.name))
  const details = new Map<string, Detail[]>()
  for (const row of await em.find(SetDetail, {}, { orderBy: { setNumber: 'asc' } })) {
    const key = JSON.stringify(row.setLog.slice(1)) // [date, exercise id]
    details.set(key, [...(details.get(key) ?? []), detailOf(row)])
  }
  const lines = [
    ['date', 'exercise', 'muscle groups', 'set', 'reps or seconds', 'kg', 'easier variation', 'its reps', 'setting', 'its value', 'reps in the time'],
  ]
  for (const log of logs) {
    const groups = (groupsOf.get(log.exerciseId) ?? []).map((id) => groupNames.get(id)).join('; ')
    const logDetails = details.get(JSON.stringify([log.date, log.exerciseId])) ?? []
    const value = log.setting === null || log.setting === undefined ? undefined : (await settingOn(em, log.exerciseId, log.date))?.value
    const named = value === undefined ? '' : (JSON.parse(String(log.setting)) as Setting)
    const setting = named ? [named.unit ? `${named.name} (${named.unit})` : named.name, value] : ['', '']
    for (let set = 1; set <= Number(log.setsDone); set++) {
      const detail = logDetails.find((d) => d.setNumber === set)
      const easier = detail?.easierReps == null ? ['', ''] : [log.easier ?? '', detail.easierReps]
      const timed = detail?.timedReps ?? ''
      lines.push([log.date, log.name, groups, set, detail?.reps ?? '', detail?.weightKg ?? '', ...easier, ...setting, timed].map(String))
    }
  }
  return lines.map((fields) => fields.map(csvField).join(',')).join('\n') + '\n'
}

/** Most weeks GET /api/history/:date sends (ten years; the app asks for 8). */
export const maxHistoryWeeks = 520

export function registerLogRoutes(app: Express) {
  /** For the routes that read or write a :date's log: answers 400 when it is no date (shared/dates.ts), and says so. */
  function refuseNoDate(date: string, res: Response) {
    if (isDate(date)) return false
    res.status(400).json({ error: 'The date is YYYY-MM-DD.' })
    return true
  }

  app.get('/api/days/:date', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    res.json(await trainingDay(requestEm(), req.params.date))
  })

  app.put('/api/days/:date/exercises/:exerciseId', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    // As SQLite would store it: Postgres would round 1.5 sets to 2.
    if (!storedAlike(req.body.setsDone)) return res.status(400).json({ error: 'setsDone is a whole number.' })
    await setSetsDone(requestEm(), req.params.date, Number(req.params.exerciseId), req.body.setsDone)
    res.status(204).end()
  })

  app.put('/api/days/:date/exercises/:exerciseId/sets/:setNumber', async (req, res) => {
    const { date, exerciseId, setNumber } = req.params
    if (refuseNoDate(date, res)) return
    if (!(await noteSet(requestEm(), date, Number(exerciseId), Number(setNumber), req.body ?? {})))
      return res.status(400).json({ error: t().training.reps(weightUnit(await unitsOf(requestEm()))) })
    res.status(204).end()
  })

  // INSERT OR IGNORE as before: a second time changes nothing; an :exerciseId that is no number (NULL, which the NOT
  // NULL ignored) neither. One that is no exercise is refused (the foreign key), as before.
  app.put('/api/days/:date/exercises/:exerciseId/skip', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    const exerciseId = Number(req.params.exerciseId)
    if (!Number.isNaN(exerciseId)) {
      assertForeignIds(exerciseId)
      const qb = (requestEm() as SqlEntityManager).createQueryBuilder(SkippedExercise).insert({ date: req.params.date, exerciseId }).onConflict().ignore()
      await qb.applyFilters()
      await qb.execute('run')
    }
    res.status(204).end()
  })

  app.delete('/api/days/:date/exercises/:exerciseId/skip', async (req, res) => {
    const exerciseId = rowId(req.params.exerciseId)
    if (exerciseId !== undefined) await requestEm().nativeDelete(SkippedExercise, { date: req.params.date, exerciseId })
    res.status(204).end()
  })

  // The day's effort: 0 for the exercises without one of their own, else that exercise's id.
  app.put('/api/days/:date/efforts/:exerciseId', async (req, res) => {
    const { date } = req.params
    const exerciseId = Number(req.params.exerciseId)
    const rpe = req.body?.rpe
    if (!isDate(date)) return res.status(400).json({ error: 'The date is YYYY-MM-DD.' })
    if (!Number.isInteger(rpe) || rpe < 1 || rpe > 10) return res.status(400).json({ error: t().training.rpe })
    const em = requestEm()
    const id = rowId(exerciseId)
    if (exerciseId !== 0 && (id === undefined || !(await em.findOne(Exercise, { id })))) return res.status(400).json({ error: t().training.noSuchExercise })
    await em.upsert(DayEffort, { date, exerciseId, rpe })
    res.status(204).end()
  })

  app.delete('/api/days/:date/efforts/:exerciseId', async (req, res) => {
    const exerciseId = rowId(req.params.exerciseId)
    if (exerciseId !== undefined) await requestEm().nativeDelete(DayEffort, { date: req.params.date, exerciseId })
    res.status(204).end()
  })

  app.put('/api/days/:date/note', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    assertBindable(req.params.date, req.body.note)
    await requestEm().upsert(DayNote, { date: req.params.date, note: req.body.note })
    res.status(204).end()
  })

  // Takes the exercise out of the date's log (an extra disappears); its details go with it (ON DELETE CASCADE).
  app.delete('/api/days/:date/exercises/:exerciseId', async (req, res) => {
    const exerciseId = rowId(req.params.exerciseId)
    if (exerciseId !== undefined) await requestEm().nativeDelete(SetLog, { date: req.params.date, exerciseId })
    res.status(204).end()
  })

  app.get('/api/weeks/:date', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    // Planned sets still to come count from ?from (the viewer's today) on; earlier days are over.
    res.json(await trainingWeek(requestEm(), req.params.date, String(req.query.from ?? req.params.date)))
  })

  app.get('/api/history/:date', async (req, res) => {
    if (refuseNoDate(req.params.date, res)) return
    const weeks = Number(req.query.weeks ?? 8)
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > maxHistoryWeeks) return res.status(400).json({ error: `Send ?weeks= from 1 to ${maxHistoryWeeks}.` })
    res.json(await trainingHistory(requestEm(), req.params.date, weeks))
  })

  app.get('/api/exercises/:id/sessions', async (req, res) => {
    const id = Number(req.params.id)
    const em = requestEm()
    const exerciseId = rowId(id) // one no row can have: none, as SQLite found none
    const sessions = exerciseId === undefined ? [] : await em.find(SetLog, { exerciseId, setsDone: { $gt: 0 } }, { orderBy: { date: 'desc' }, limit: 30 })
    const weights = await loadWeightLog(em)
    const answer = []
    for (const session of sessions)
      answer.push({
        date: session.date,
        setsDone: session.setsDone,
        details: await setDetails(em, session.date, id),
        rpe: await effortOf(em, session.date, id),
        bodyKg: bodyKgOn(weights, session.date),
        setting: (await settingOn(em, id, session.date))?.value ?? null,
      })
    res.json(answer)
  })

  app.get('/api/export.csv', async (_req, res) => {
    const csv = await setsCsv(requestEm())
    res
      .attachment(`training-sets-${new Date().toISOString().slice(0, 10)}.csv`)
      .type('text/csv')
      .send(csv)
  })
}

/**
 * The training days from..to: those whose weekday has a required exercise in the plan in force then, and those with
 * sets logged (supplements taken on training days are due on them).
 */
export async function trainingDates(em: EntityManager, from: string, to: string) {
  const plans = await plansOf(em)
  const required = new Set((await em.find(PlanEntry, { optional: 0 })).map((entry) => `${entry.planId} ${entry.weekday}`))
  const dates = new Set<string>()
  for (let date = from; date <= to; date = addDays(date, 1)) if (required.has(`${planIdIn(plans, date)} ${weekdayOf(date)}`)) dates.add(date)
  for (const log of await em.find(SetLog, { date: { $gte: from, $lte: to }, setsDone: { $gt: 0 } })) dates.add(log.date)
  return dates
}
