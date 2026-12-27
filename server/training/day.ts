// The Training day: what is planned on a date and what was done of it (log.ts), each exercise with its last time, record
// and stall. Sent by GET /api/days/:date (log.routes.ts). Through the ORM, as log.ts says.
import type { EntityManager } from '@mikro-orm/core'
import { weekdayOf } from '../../shared/dates.ts'
import { loadWeightLog, profileOn, type WeightLog } from '../body/index.ts'
import { holidayOn } from '../../shared/training/holidays.ts'
import { askedInstead } from '../../shared/training/instead.ts'
import { calendarOf, keptApart, planIdIn } from './plan.ts'
import { DayNote, Exercise, PlanEntry, SetLog, SkippedExercise } from './entities.ts'
import { bodyKgOn, effortsOn, setDetails } from './log.ts'
import { recordOf, recordSetsOf } from './records.ts'
import { settingOn } from './setting.ts'
import { effortsBefore, loggingOf, othersPlannedIn, sessionsOf, skippedIn } from './stall.ts'
import { rankingOf } from '../../shared/training/rules.ts'
import { lighterWeek, stallOf, type DayStall, type StallSession } from '../../shared/training/stall.ts'
import { bandsOf } from './bands.ts'
import { climbedBefore, climbsOfDay } from './climbs.ts'
import { swapsMade } from './swaps.ts'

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
  optional: boolean
  setsDone: number
  extra: boolean
  skipped: boolean
  insteadOf?: number // an extra done instead of this exercise, which the plan has that day (a swap)
}

/**
 * The Training day: entries of the weekday in the plan that applies on date (with sets done, skipped), each followed by
 * the one swapped in for it, with what that takes over (swaps.ts), then the other extras; details, the setting that day
 * (and since when), whether it is kept apart and last time, record, stall (and the lighter week it asked for), note; the
 * holiday the date lies in (or null). Last time, the record and the stall are of the sessions before date: what is
 * logged on it changes none of them. Boulders only where there are any: an entry's climbs, and what was climbed before
 * the day.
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
  const plannedRows = entries
    .filter((entry) => exercise.has(entry.exerciseId))
    .map((entry): DayRow => ({
      exerciseId: entry.exerciseId,
      name: exercise.get(entry.exerciseId)!.name,
      sets: entry.sets,
      reps: entry.reps,
      notes: entry.notes,
      optional: entry.optional === 1,
      setsDone: setsDone.get(entry.exerciseId) ?? 0,
      extra: false,
      skipped: skipped.has(entry.exerciseId),
    }))
  const extras = exercises
    .filter((e) => extraIds.includes(e.id))
    .map((e): DayRow => ({
      exerciseId: e.id,
      name: e.name,
      sets: '',
      reps: '',
      notes: '',
      optional: false,
      setsDone: setsDone.get(e.id)!,
      extra: true,
      skipped: false,
    }))
  // One swapped in comes after the planned one, asked for what that one had still to do.
  const swappedIn = new Map<DayRow, DayRow>()
  for (const swap of await swapsMade(em, date, date)) {
    const planned = plannedRows.find((row) => row.exerciseId === swap.planned)
    const extra = extras.find((row) => row.exerciseId === swap.instead)
    if (planned && extra) swappedIn.set(planned, Object.assign(extra, askedInstead(planned, swap.from, swap.to), { insteadOf: swap.planned }))
  }
  const rows = [...plannedRows.flatMap((row) => [row, swappedIn.get(row) ?? []].flat()), ...extras.filter((row) => row.insteadOf === undefined)]
  const note = (await em.findOne(DayNote, { date }))?.note ?? ''
  const weights = await loadWeightLog(em)
  const climbs = await climbsOfDay(em, date)
  const before = await climbedBefore(em, date)
  const bands = await bandsOf(em)
  const rpeOn = await effortsBefore(em, date)
  const setsBefore = await recordSetsOf(em, [...exercise.keys()], date) // read once: the records, last time and the stalls
  const othersPlanned = await othersPlannedIn(em, calendar, [...exercise.keys()])
  const skippedOn = await skippedIn(em, [...exercise.keys()])
  const losing = (await profileOn(em, date))?.goal === 'cut'
  const dayEntries = []
  for (const row of rows) {
    const logging = loggingOf(exercise.get(row.exerciseId)!)
    const sets = setsBefore.get(row.exerciseId)!
    const best = recordOf(sets, rankingOf(logging, bands)) // the personal record to beat
    // Last time and the stall go by the sessions of the same kind: one kept apart on a holiday (keptApart) goes on from
    // those kept apart, of any holiday; every other one skips them.
    const apart = keptApart(calendar.holidays, date, row.exerciseId)
    const sessions = sessionsOf(sets, logging, weights, skippedOn(row.exerciseId), rpeOn).filter(
      (s) => keptApart(calendar.holidays, s.date, row.exerciseId) === apart,
    )
    const last = sessions.at(-1)
    const others = othersPlanned(row.exerciseId, row.reps) // planned with other reps then: a stall says nothing about these
    const stall = last && !others(last.date) ? stallOf(sessions, logging, bands, date) : null
    dayEntries.push({
      ...row,
      details: await setDetails(em, date, row.exerciseId),
      setting: await settingOn(em, row.exerciseId, date),
      apart,
      previous: last ? await lastTime(em, weights, row.exerciseId, last) : null,
      best: best && { ...best, bodyKg: bodyKgOn(weights, best.date) },
      ...(climbs.has(row.exerciseId) && { climbs: climbs.get(row.exerciseId) }),
      stall: stall && ({ sessions: stall.sessions, since: stall.since, hard: stall.hard, holding: losing && stall.held } satisfies DayStall),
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
