// The training log: per date the sets done of each exercise, the reps/kg of single done sets (set details), planned
// exercises skipped on purpose and the day's note; read back as the Training day, the week's sets per muscle group,
// the history, an exercise's sessions, the CSV, and what "From training" is worked out from (trainingSourcesFrom).
// Also the effort of a day (session RPE 1–10): one for the exercises with their own (bouldering), one for the rest.
// The rules of a set are in shared/training/rules.ts, shared with the client. The tables are in entities.ts, the
// routes in log.routes.ts.
//
// Through the ORM (orm.ts). Rows are written with insert, upsert, nativeUpdate and nativeDelete, never by changing a
// loaded entity, and read with find: an entity found again in the same EntityManager after its row changed keeps the
// values it had where the column became NULL (MikroORM merges only what isn't NULL), so a request never reads a row
// again after changing it. Joins and sums are worked out in TypeScript from the rows (no bigint sums as strings, no
// NULL ordering); text is ordered by the database or by compareText, as SQL did.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { csvField } from '../platform/csv.ts'
import { addDays, weekdayOf, weekOf } from '../../shared/dates.ts'
import { loadWeightLog, type WeightLog } from '../body/index.ts'
import { secondarySetsOf } from '../settings/index.ts'
import type { TrainingSource } from '../../shared/activities/from-training.ts'
import { holidayOn } from '../../shared/training/holidays.ts'
import { calendarOf, keptApart, planIdIn } from './plan.ts'
import { DayEffort, DayNote, Exercise, ExerciseGroup, MuscleGroup, PlanEntry, SetDetail, SetLog, SkippedExercise } from './entities.ts'
import { type Muscles, musclesOf } from './exercises.ts'
import { recordOf, recordSetsOf } from './records.ts'
import { settingOn } from './setting.ts'
import { effortsBefore, loggingOf, othersPlannedIn, sessionsOf, skippedIn } from './stall.ts'
import { detailsWithin, isKg, isReps, setRange, withSetDetail, type SetDetail as Detail, type Setting } from '../../shared/training/rules.ts'
import { lighterWeek, stallOf, type StallSession } from '../../shared/training/stall.ts'
import { type SecondarySets, weekTotals, type WeekDay, type WeekSources } from '../../shared/training/week.ts'
import { bandIdsOf, fitsBands, isBandIds } from '../../shared/training/bands.ts'
import { bandsIn, bandsOf, bandsText } from './bands.ts'
import { climbedBefore, climbsOfDay, dropClimbs } from './climbs.ts'
import { compareText, groupBy, plainRows, rowId } from '../platform/orm-types.ts'
import { userOf } from '../platform/owner.ts'

export type Effort = { exerciseId: number; rpe: number }

async function effortsOn(em: EntityManager, date: string): Promise<Effort[]> {
  const rows = await em.find(DayEffort, { date }, { orderBy: { exerciseId: 'asc' } })
  return rows.map(({ exerciseId, rpe }) => ({ exerciseId, rpe }))
}

/** The effort that applies to an exercise on a date: its own, or the one of the rest. Null when none was given. */
export async function effortOf(em: EntityManager, date: string, exerciseId: number) {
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
  bands: bandsIn(row.bands),
})

/** Reps/weight of the done sets of one exercise on one date. */
export async function setDetails(em: EntityManager, date: string, exerciseId: number) {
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
    const changed =
      (['reps', 'weightKg', 'easierReps', 'timedReps'] as const).some((value) => old?.[value] !== detail[value]) ||
      bandsText(old?.bands) !== bandsText(detail.bands)
    if (changed)
      await em.upsert(SetDetail, {
        setLog: [userOf(em), date, exerciseId],
        setNumber: detail.setNumber,
        reps: detail.reps,
        weightKg: detail.weightKg,
        easierReps: detail.easierReps,
        timedReps: detail.timedReps,
        bands: bandsText(detail.bands),
      })
  }
}

/** The last session before a date, as "Last time" shows it, to repeat or beat: also its effort, body weight and setting. */
async function lastTime(em: EntityManager, weights: WeightLog, exerciseId: number, { date, rpe, setting }: StallSession) {
  return { date, details: await setDetails(em, date, exerciseId), rpe, bodyKg: bodyKgOn(weights, date), setting }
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
 * details, the setting that day (and since when), whether it is kept apart and last time, record, stall (and the lighter
 * week it asked for), note; the holiday the date lies in (or null). Last time, the record and the stall are of the
 * sessions before date: what is logged on it changes none of them. Boulders only where there are any: an entry's
 * climbs, and what was climbed before the day.
 */
export async function trainingDay(em: EntityManager, date: string) {
  const calendar = await calendarOf(em)
  const planId = Number(planIdIn(calendar, date))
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
  const climbs = await climbsOfDay(em, date)
  const before = await climbedBefore(em, date)
  const bands = await bandsOf(em)
  const rpeOn = await effortsBefore(em, date)
  const setsBefore = await recordSetsOf(em, [...exercise.keys()], date) // read once: the records, last time and the stalls
  const othersPlanned = await othersPlannedIn(em, calendar, [...planned])
  const skippedOn = await skippedIn(em, [...exercise.keys()])
  const dayEntries = []
  for (const row of rows) {
    const logging = loggingOf(exercise.get(row.exerciseId)!)
    const sets = setsBefore.get(row.exerciseId)!
    const best = await recordOf(em, row.exerciseId, sets, bands) // the personal record to beat
    // Last time and the stall go by the sessions of the same kind: one kept apart on a holiday (keptApart) goes on from
    // those kept apart, of any holiday; every other one skips them.
    const apart = keptApart(calendar.holidays, date, row.exerciseId)
    const sessions = sessionsOf(sets, logging, weights, skippedOn(row.exerciseId), rpeOn).filter(
      (s) => keptApart(calendar.holidays, s.date, row.exerciseId) === apart,
    )
    const last = sessions.at(-1)
    const others = othersPlanned(row.exerciseId, row.reps) // planned with other reps then: a stall says nothing about these
    dayEntries.push({
      ...row,
      optional: row.optional === 1,
      extra: row.extra === 1,
      skipped: row.skipped === 1,
      details: await setDetails(em, date, row.exerciseId),
      setting: await settingOn(em, row.exerciseId, date),
      apart,
      previous: last ? await lastTime(em, weights, row.exerciseId, last) : null,
      best: best && { ...best, bodyKg: bodyKgOn(weights, best.date) },
      ...(climbs.has(row.exerciseId) && { climbs: climbs.get(row.exerciseId) }),
      stall: last && !others(last.date) ? stallOf(sessions, logging, bands, date) : null,
      lighterWeek: lighterWeek(sessions, logging, bands, date, others),
    })
  }
  return {
    date,
    holiday: holidayOn(calendar.holidays, date) ?? null,
    entries: dayEntries,
    note,
    efforts: await effortsOn(em, date),
    bodyKg: bodyKgOn(weights, date),
    ...(before && { climbedBefore: before }),
  }
}

/** Sets done of an exercise on a date (an extra when it isn't planned then); details of sets taken back go, and a session's boulders with it. */
export async function setSetsDone(em: EntityManager, date: string, exerciseId: number, setsDone: number) {
  await em.upsert(SetLog, { date, exerciseId, setsDone })
  const before = await setDetails(em, date, exerciseId)
  await storeDetails(em, date, exerciseId, before, detailsWithin(before, setsDone))
  await dropClimbs(em, date, exerciseId, setsDone)
}

/**
 * Puts an exercise on a date as an extra, without a set. On it already it stays as it is, with the sets logged on
 * another device meanwhile: a phone may send this long after it was tapped.
 */
export async function addExtra(em: EntityManager, date: string, exerciseId: number) {
  // INSERT … ON CONFLICT DO NOTHING (the query builder: em.insert has none).
  const qb = (em as SqlEntityManager).createQueryBuilder(SetLog).insert({ date, exerciseId, setsDone: 0 }).onConflict().ignore()
  await qb.applyFilters()
  await qb.execute('run')
}

/**
 * Takes an exercise out of a date's log (an extra disappears): its details and boulders go with it (ON DELETE CASCADE),
 * and its own effort. One transaction.
 */
export async function takeOut(em: EntityManager, date: string, exerciseId: number) {
  await em.transactional(async (em) => {
    await em.nativeDelete(SetLog, { date, exerciseId })
    await dropEffort(em, date, exerciseId)
  })
}

/**
 * Takes an extra off a date, and its own effort, while nothing is logged of it: with sets it stays ('has sets', nothing
 * written). Gone already is as wanted. One transaction.
 */
export async function takeOffExtra(em: EntityManager, date: string, exerciseId: number): Promise<'taken off' | 'has sets'> {
  return em.transactional(async (em) => {
    await em.nativeDelete(SetLog, { date, exerciseId, setsDone: 0 })
    if (await em.count(SetLog, { date, exerciseId })) return 'has sets'
    await dropEffort(em, date, exerciseId)
    return 'taken off'
  })
}

/** An exercise's own effort of a date goes with it; 0, the one of the rest, is no exercise's. */
const dropEffort = async (em: EntityManager, date: string, exerciseId: number) => {
  if (exerciseId !== 0) await em.nativeDelete(DayEffort, { date, exerciseId })
}

/**
 * Notes reps/kg (and easier reps, reps in the time, the bands used) of one set (all null removes them). Answers what is
 * wrong instead, writing nothing: 'values' a set can't hold, 'bands' that are not up to 3 of the person's bands, each
 * at most as often as they have it (archived ones are taken: a set noted offline before is kept). The bands the set
 * holds already may stay, also when fewer of them are owned now: a correction of its reps sends them again.
 */
export async function noteSet(
  em: EntityManager,
  date: string,
  exerciseId: number,
  setNumber: number,
  { reps = null, weightKg = null, easierReps = null, timedReps = null, bands = null }: Record<string, unknown>,
): Promise<'values' | 'bands' | null> {
  if (!isReps(reps) || !isKg(weightKg) || !isReps(easierReps) || !isReps(timedReps)) return 'values'
  if (!isBandIds(bands)) return 'bands'
  const ids = bandIdsOf(bands)
  const before = await setDetails(em, date, exerciseId)
  const held = before.find((detail) => detail.setNumber === setNumber)?.bands
  if (ids && bandsText(ids) !== bandsText(held) && !fitsBands(ids, await bandsOf(em))) return 'bands'
  const detail = { setNumber, reps, weightKg, easierReps, timedReps, bands: ids }
  await storeDetails(em, date, exerciseId, before, withSetDetail(before, await setsDoneOn(em, date, exerciseId), detail))
  return null
}

/**
 * The muscle groups of each exercise that has any (exercise id → its groups, by id). Plain rows, not entities: entities
 * with a key of three columns take their time.
 */
async function groupsByExercise(em: EntityManager): Promise<Map<number, Muscles>> {
  const fields = ['exerciseId', 'groupId', 'secondary'] as const
  const links = await plainRows(em, ExerciseGroup, {}, { fields: [...fields], orderBy: { groupId: 'asc', exerciseId: 'asc' } })
  return new Map([...groupBy(links, (link) => link.exerciseId)].map(([id, links]) => [id, musclesOf(links)]))
}

/** What sets per muscle group are counted by (weekTotals): each exercise's groups, by id, and how secondary ones count. */
async function countedBy(em: EntityManager): Promise<{ exercises: WeekSources['exercises']; counting: SecondarySets }> {
  const exercises = [...(await groupsByExercise(em))].map(([id, muscles]) => ({ id, ...muscles }))
  return { exercises: exercises.sort((a, b) => a.id - b.id), counting: await secondarySetsOf(em) }
}

/**
 * What the week start..end is counted from: each exercise's muscle groups, and per day the sets done of each exercise
 * and those its required plan entries ask for from `from` on (each day's plan), by date, then exercise.
 */
async function weekSources(em: EntityManager, start: string, end: string, from: string): Promise<WeekSources> {
  const calendar = await calendarOf(em)
  const days = new Map<string, WeekDay>()
  const dayOf = (date: string, exerciseId: number) => {
    const key = `${date} ${exerciseId}`
    if (!days.has(key)) days.set(key, { date, exerciseId, planned: [], setsDone: 0, skipped: false })
    return days.get(key)!
  }
  const range = { date: { $gte: start, $lte: end } }
  for (const log of await plainRows(em, SetLog, range, { fields: ['date', 'exerciseId', 'setsDone'] })) dayOf(log.date, log.exerciseId).setsDone = log.setsDone
  for (let date = from; date <= end; date = addDays(date, 1)) {
    const where = { planId: planIdIn(calendar, date), weekday: weekdayOf(date), optional: 0 }
    for (const entry of await em.find(PlanEntry, where, { orderBy: { id: 'asc' } }))
      dayOf(date, entry.exerciseId).planned.push(setRange(String(entry.sets)).min)
  }
  for (const skip of await plainRows(em, SkippedExercise, range, { fields: ['date', 'exerciseId'] })) {
    const day = days.get(`${skip.date} ${skip.exerciseId}`)
    if (day) day.skipped = true // (one with nothing done or planned to come counts nothing)
  }
  return {
    ...(await countedBy(em)),
    days: [...days.values()].sort((a, b) => compareText(a.date, b.date) || a.exerciseId - b.exerciseId),
  }
}

/** Sets done per muscle group start..end (every group, by id; 0 without any), counted as the week's (weekTotals). */
async function groupTotals(em: EntityManager, counted: Awaited<ReturnType<typeof countedBy>>, start: string, end: string) {
  const groups = await em.find(MuscleGroup, {}, { orderBy: { id: 'asc' } })
  const logs = await plainRows(em, SetLog, { date: { $gte: start, $lte: end } }, { fields: ['date', 'exerciseId', 'setsDone'] })
  const days = logs.map(({ date, exerciseId, setsDone }) => ({ date, exerciseId, setsDone, planned: [], skipped: false }))
  return weekTotals(groups, { ...counted, days }).map(({ id, name, setsDone }) => ({ id, name, setsDone }))
}

/**
 * The week of date: sets per muscle group, and those still planned from `from` (the viewer's today) on; with what it is
 * counted from, so the app counts sets and skips not sent yet the same way (weekTotals).
 */
export async function trainingWeek(em: EntityManager, date: string, from: string) {
  const { start, end } = weekOf(date)
  const groups = (await em.find(MuscleGroup, {}, { orderBy: { id: 'asc' } })).map(({ id, name }) => ({ id, name }))
  const sources = await weekSources(em, start, end, from > start ? from : start)
  return { start, end, groups: weekTotals(groups, sources), sources }
}

/** The given number of weeks up to the one containing date (oldest first) and the training days in them. */
export async function trainingHistory(em: EntityManager, date: string, weekCount: number) {
  const weeks = []
  const counted = await countedBy(em)
  for (let back = weekCount - 1; back >= 0; back--) {
    const { start, end } = weekOf(addDays(date, -7 * back))
    weeks.push({ start, end, groups: await groupTotals(em, counted, start, end) })
  }
  // Sets done per date, oldest first; days with none left out.
  const range = { date: { $gte: weeks[0].start, $lte: weeks[weeks.length - 1].end } }
  const logs = await plainRows(em, SetLog, range, { fields: ['date', 'exerciseId', 'setsDone'], orderBy: { date: 'asc' } })
  const totals = new Map<string, number>()
  for (const log of logs) totals.set(log.date, (totals.get(log.date) ?? 0) + log.setsDone)
  const days = [...totals].filter(([, setsDone]) => setsDone > 0)
  // An exercise's own effort only with its sets: it stays noted when they are taken back.
  const done = new Set(logs.filter((log) => log.setsDone > 0).map((log) => `${log.date} ${log.exerciseId}`))
  const efforts = (await em.find(DayEffort, { date: { $in: days.map(([day]) => day) } }, { orderBy: { exerciseId: 'asc' } })).filter(
    ({ date, exerciseId }) => exerciseId === 0 || done.has(`${date} ${exerciseId}`),
  )
  const trainingDays = days.map(([day, setsDone]) => ({
    date: day,
    setsDone,
    efforts: efforts.filter((effort) => effort.date === day).map(({ exerciseId, rpe }): Effort => ({ exerciseId, rpe })),
  }))
  return { weeks, trainingDays }
}

/**
 * Date → every exercise that counts as an activity (active ones, and archived ones with sets on date), with the date's
 * sets done and whether it was skipped: what "From training" is worked out from (activities/from-training.ts). For
 * every date from..to, read at once (the day energy of a range).
 */
export async function trainingSourcesFrom(em: EntityManager, from: string, to: string): Promise<(date: string) => TrainingSource[]> {
  const exercises = await em.find(Exercise, { activityCode: { $ne: null } }, { orderBy: { id: 'asc' } })
  const range = { date: { $gte: from, $lte: to } }
  const logs = groupBy(await em.find(SetLog, range), (log) => log.date)
  const skips = groupBy(await em.find(SkippedExercise, range), (row) => row.date)
  const calendar = await calendarOf(em)
  const planIds = [...new Set(datesFrom(from, to).map((date) => planIdIn(calendar, date)))].filter((id) => id !== undefined)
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
      entries.get(`${planIdIn(calendar, date)} ${weekdayOf(date)}`) ?? [],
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

/** One row per done set, for spreadsheets: by date, then exercise name. Its bands last, by name ("Red + Blue"). */
export async function setsCsv(em: EntityManager) {
  const bandNames = new Map((await bandsOf(em)).map((band) => [band.id, band.name])) // archived ones too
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
    ['date', 'exercise', 'muscle groups', 'set', 'reps or seconds', 'kg', 'easier variation', 'its reps', 'setting', 'its value', 'reps in the time', 'bands'],
  ]
  for (const log of logs) {
    const groups = (groupsOf.get(log.exerciseId)?.groupIds ?? []).map((id) => groupNames.get(id)).join('; ')
    const logDetails = details.get(JSON.stringify([log.date, log.exerciseId])) ?? []
    const value = log.setting === null || log.setting === undefined ? undefined : (await settingOn(em, log.exerciseId, log.date))?.value
    const named = value === undefined ? '' : (JSON.parse(String(log.setting)) as Setting)
    const setting = named ? [named.unit ? `${named.name} (${named.unit})` : named.name, value] : ['', '']
    for (let set = 1; set <= Number(log.setsDone); set++) {
      const detail = logDetails.find((d) => d.setNumber === set)
      const easier = detail?.easierReps == null ? ['', ''] : [log.easier ?? '', detail.easierReps]
      const timed = detail?.timedReps ?? ''
      const bands = (detail?.bands ?? []).map((id) => bandNames.get(id)).join(' + ')
      lines.push([log.date, log.name, groups, set, detail?.reps ?? '', detail?.weightKg ?? '', ...easier, ...setting, timed, bands].map(String))
    }
  }
  return lines.map((fields) => fields.map(csvField).join(',')).join('\n') + '\n'
}

/**
 * The training days from..to: those whose weekday has a required exercise in the plan in force then, and those with
 * sets logged (supplements taken on training days are due on them).
 */
export async function trainingDates(em: EntityManager, from: string, to: string) {
  const calendar = await calendarOf(em)
  const required = new Set((await em.find(PlanEntry, { optional: 0 })).map((entry) => `${entry.planId} ${entry.weekday}`))
  const dates = new Set<string>()
  for (let date = from; date <= to; date = addDays(date, 1)) if (required.has(`${planIdIn(calendar, date)} ${weekdayOf(date)}`)) dates.add(date)
  for (const log of await em.find(SetLog, { date: { $gte: from, $lte: to }, setsDone: { $gt: 0 } })) dates.add(log.date)
  return dates
}
