// The training log over time: a week's sets per muscle group, done and still planned, and for the History its weeks and
// training days and an exercise's sessions. How sets count is shared/training/week.ts's, shared with the client. The
// routes are in log.routes.ts.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { addDays, weekdayOf, weekOf } from '../../shared/dates.ts'
import { loadWeightLog } from '../body/index.ts'
import { secondarySetsOf } from '../settings/index.ts'
import { calendarOf, planIdIn } from './plan.ts'
import { DayEffort, MuscleGroup, PlanEntry, SetLog, SkippedExercise } from './entities.ts'
import { groupsByExercise } from './exercises.ts'
import { bodyKgOn, effortOf, setDetails, type Effort } from './log.ts'
import { settingOn } from './setting.ts'
import { swapsMade } from './swaps.ts'
import { climbsOfExercise } from './climbs.ts'
import { countsAlike } from '../../shared/training/instead.ts'
import { setRange } from '../../shared/training/rules.ts'
import { type SecondarySets, weekTotals, type WeekDay, type WeekSources } from '../../shared/training/week.ts'
import { compareText, plainRows, rowId } from '../platform/orm-types.ts'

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
  const firstEntry = new Map<string, InferEntity<typeof PlanEntry>>() // by date and exercise, optional ones too
  const dayOf = (date: string, exerciseId: number) => {
    const key = `${date} ${exerciseId}`
    if (!days.has(key)) days.set(key, { date, exerciseId, planned: [], setsDone: 0, skipped: false })
    return days.get(key)!
  }
  const range = { date: { $gte: start, $lte: end } }
  for (const log of await plainRows(em, SetLog, range, { fields: ['date', 'exerciseId', 'setsDone'] })) dayOf(log.date, log.exerciseId).setsDone = log.setsDone
  for (let date = from; date <= end; date = addDays(date, 1)) {
    const where = { planId: planIdIn(calendar, date), weekday: weekdayOf(date) }
    for (const entry of await em.find(PlanEntry, where, { orderBy: { position: 'asc nulls first', id: 'asc' } })) {
      const key = `${date} ${entry.exerciseId}`
      if (!firstEntry.has(key)) firstEntry.set(key, entry)
      if (!entry.optional) dayOf(date, entry.exerciseId).planned.push(setRange(String(entry.sets)).min)
    }
  }
  for (const skip of await plainRows(em, SkippedExercise, range, { fields: ['date', 'exerciseId'] })) {
    const day = days.get(`${skip.date} ${skip.exerciseId}`)
    if (day) day.skipped = true // (one with nothing done or planned to come counts nothing)
  }
  // One swapped in takes over the sets the planned one had still to do, unless the plan has it that day itself.
  for (const { date, planned, instead, from, to } of await swapsMade(em, start, end)) {
    const day = days.get(`${date} ${instead}`)
    const entry = firstEntry.get(`${date} ${planned}`)
    if (day && !firstEntry.has(`${date} ${instead}`) && entry?.sets && !entry.optional && countsAlike(from, to)) day.insteadOf = planned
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

/** An exercise's last 30 sessions with sets done, the newest first, for the History: a chart and a table of them. */
export async function lastSessions(em: EntityManager, id: number) {
  const exerciseId = rowId(id)
  if (exerciseId === undefined) return [] // (no row can have it: none, as SQLite found none)
  const logs = await em.find(SetLog, { exerciseId, setsDone: { $gt: 0 } }, { orderBy: { date: 'desc' }, limit: 30 })
  const weights = await loadWeightLog(em)
  const climbs = await climbsOfExercise(em, exerciseId)
  const sessions = []
  for (const { date, setsDone } of logs)
    sessions.push({
      date,
      setsDone,
      details: await setDetails(em, date, exerciseId),
      rpe: await effortOf(em, date, exerciseId),
      bodyKg: bodyKgOn(weights, date),
      setting: (await settingOn(em, exerciseId, date))?.value ?? null,
      ...(climbs.has(date) && { climbs: climbs.get(date) }),
    })
  return sessions
}
