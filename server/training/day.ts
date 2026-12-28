// The Training day: what is planned on a date and what was done of it (log.ts), each exercise with its last time, record
// and stall. Sent by GET /api/days/:date (log.routes.ts). Through the ORM, as log.ts says.
import type { EntityManager } from '@mikro-orm/core'
import { loadWeightLog, profileOn, type WeightLog } from '../body/index.ts'
import { holidayOn } from '../../shared/training/holidays.ts'
import { asksFrom } from './asks.ts'
import { calendarOf, keptApart } from './plan.ts'
import { DayNote } from './entities.ts'
import { bodyKgOn, effortsOn, setDetails } from './log.ts'
import { recordOf, recordSetsOf } from './records.ts'
import { settingOn } from './setting.ts'
import { skillsOn } from './skills.ts'
import { effortsBefore, loggingOf, othersPlannedIn, sessionsOf, skippedIn } from './stall.ts'
import { rankingOf } from '../../shared/training/rules.ts'
import { lighterWeek, stallOf, type DayStall, type StallSession } from '../../shared/training/stall.ts'
import { bandsOf } from './bands.ts'
import { climbedBefore, climbsOfDay } from './climbs.ts'

/** The last session before a date, as "Last time" shows it, to repeat or beat: also its effort, body weight and setting. */
async function lastTime(em: EntityManager, weights: WeightLog, exerciseId: number, { date, rpe, setting }: StallSession) {
  return { date, details: await setDetails(em, date, exerciseId), rpe, bodyKg: bodyKgOn(weights, date), setting }
}

/**
 * The Training day: what it asks for (asks.ts), each exercise with its set details, the setting that day
 * (and since when), whether it is kept apart and last time, record, stall (and the lighter week it asked for), note; the
 * holiday the date lies in (or null). Last time, the record and the stall are of the sessions before date: what is
 * logged on it changes none of them. Boulders only where there are any: an entry's climbs, and what was climbed before
 * the day; a skill only where the exercise is a step of one followed (skills.ts).
 */
export async function trainingDay(em: EntityManager, date: string) {
  const calendar = await calendarOf(em)
  const { exercises } = (await asksFrom(em, date, date, calendar))(date)
  const ids = exercises.map((row) => row.exercise.id)
  const note = (await em.findOne(DayNote, { date }))?.note ?? ''
  const weights = await loadWeightLog(em)
  const climbs = await climbsOfDay(em, date)
  const before = await climbedBefore(em, date)
  const bands = await bandsOf(em)
  const rpeOn = await effortsBefore(em, date)
  const setsBefore = await recordSetsOf(em, ids, date) // read once: the records, last time and the stalls
  const othersPlanned = await othersPlannedIn(em, calendar, ids)
  const skippedOn = await skippedIn(em, ids)
  const skillOf = await skillsOn(
    em,
    date,
    calendar,
    weights,
    exercises.map((row) => row.exercise),
  )
  const losing = (await profileOn(em, date))?.goal === 'cut'
  const dayEntries = []
  for (const { exercise, entry, sets, reps, optional, setsDone, extra, skipped, insteadOf } of exercises) {
    const { id: exerciseId, name } = exercise
    const logging = loggingOf(exercise)
    const setsLogged = setsBefore.get(exerciseId)!
    const best = recordOf(setsLogged, rankingOf(logging, bands)) // the personal record to beat
    // Last time and the stall go by the sessions of the same kind: one kept apart on a holiday (keptApart) goes on from
    // those kept apart, of any holiday; every other one skips them.
    const apart = keptApart(calendar.holidays, date, exerciseId)
    const sessions = sessionsOf(setsLogged, logging, weights, skippedOn(exerciseId), rpeOn).filter(
      (s) => keptApart(calendar.holidays, s.date, exerciseId) === apart,
    )
    const last = sessions.at(-1)
    const others = othersPlanned(exerciseId, reps) // planned with other reps then: a stall says nothing about these
    const stall = last && !others(last.date) ? stallOf(sessions, logging, bands, date) : null
    const skill = skillOf(exercise, { sets, reps, sessions, apart })
    dayEntries.push({
      exerciseId,
      name,
      sets,
      reps,
      notes: entry?.notes ?? '',
      optional,
      setsDone,
      extra,
      skipped,
      ...(insteadOf !== undefined && { insteadOf }),
      details: await setDetails(em, date, exerciseId),
      setting: await settingOn(em, exerciseId, date),
      apart,
      previous: last ? await lastTime(em, weights, exerciseId, last) : null,
      best: best && { ...best, bodyKg: bodyKgOn(weights, best.date) },
      ...(climbs.has(exerciseId) && { climbs: climbs.get(exerciseId) }),
      stall: stall && ({ sessions: stall.sessions, since: stall.since, hard: stall.hard, holding: losing && stall.held } satisfies DayStall),
      lighterWeek: lighterWeek(sessions, logging, bands, date, others),
      ...(skill && { skill }),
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
