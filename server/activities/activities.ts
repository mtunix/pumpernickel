// Activities: the Compendium search, manual activities per date, and "From training" (done sets → minutes → kcal).
// The tables are in entities.ts, the routes in activities.routes.ts.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { localDate } from '../../shared/dates.ts'
import { trainingSources, trainingSourcesFrom } from '../training/index.ts'
import { curatedCodes } from './curated.ts'
import { fromTraining, type TrainingInputs } from '../../shared/activities/from-training.ts'
import type { EntityManager } from '@mikro-orm/core'
import { batches, groupBy, plainRows, rowId } from '../platform/orm-types.ts'
import { Activity, TrainingMinutes } from './entities.ts'

export type CompendiumActivity = { code: string; met: number; heading: string; description: string }

export const compendium: CompendiumActivity[] = JSON.parse(readFileSync(join(import.meta.dirname, 'compendium-2024.json'), 'utf8'))
export const byCode = new Map(compendium.map((activity) => [activity.code, activity]))

export function compendiumActivity(code: string) {
  return byCode.get(code)
}

/** Activities whose code, heading or description contain all words of query, the curated ones first (at most limit). Without a query: the curated list. */
export function searchCompendium(query: string, limit = 50) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const rank = (code: string) => (curatedCodes.includes(code) ? curatedCodes.indexOf(code) : curatedCodes.length)
  const found = words.length
    ? compendium.filter((a) => words.every((word) => `${a.code} ${a.heading} ${a.description}`.toLowerCase().includes(word)))
    : curatedCodes.map((code) => byCode.get(code)!)
  return found
    .toSorted((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code))
    .slice(0, words.length ? limit : undefined)
    .map((a) => ({ ...a, curated: curatedCodes.includes(a.code) }))
}

export type DayActivity = {
  source: 'training' | 'manual'
  id: number | null // manual activities only
  code: string
  description: string
  met: number
  minutes: number
  kcal: number | null // null for training activities before the first weigh-in
  note: string // manual: the note; training: the exercises it comes from
  setMinutes: number | null // training: done sets × minutes per set
  overridden: boolean // training: minutes set by hand for this date
}

/** What the date's "From training" is worked out from: the exercises' sets, minutes set by hand, their activities. */
export async function trainingInputs(em: EntityManager, date: string): Promise<TrainingInputs> {
  const overrides = await em.find(TrainingMinutes, { date }, { orderBy: { activityCode: 'asc' } })
  return trainingInputsOf(
    date,
    await trainingSources(em, date),
    overrides.map(({ activityCode, minutes }) => ({ code: activityCode, minutes })),
  )
}

/** The inputs of date; its plan's sessions still to come count as Planned only on today (the server's date). */
function trainingInputsOf(date: string, sources: TrainingInputs['sources'], overrides: TrainingInputs['overrides']): TrainingInputs {
  const codes: TrainingInputs['codes'] = {}
  for (const code of [...sources.map((s) => s.code), ...overrides.map((o) => o.code)]) {
    const activity = byCode.get(code)
    if (activity) codes[code] = { description: activity.description, met: activity.met }
  }
  return { sources, overrides, codes, planned: date === localDate() }
}

type ManualRow = { id: number; code: string; minutes: number; kcal: number; note: string }

/** Training and manual activities of a date; training kcal with the weight given. */
export async function dayActivities(em: EntityManager, date: string, kg: number | undefined, training: TrainingInputs) {
  const manual = await em.find(Activity, { date }, { orderBy: { id: 'asc' } })
  return dayActivitiesOf(training, kg, manual)
}

/**
 * trainingInputs and dayActivities of every date from..to, read at once (the day energy of a range, the adaptive
 * TDEE's inputs): each date's answers as those give them.
 */
export async function activitiesFrom(em: EntityManager, from: string, to: string) {
  const range = { date: { $gte: from, $lte: to } }
  const sources = await trainingSourcesFrom(em, from, to)
  const overrides = groupBy(await em.find(TrainingMinutes, range, { orderBy: { date: 'asc', activityCode: 'asc' } }), (row) => row.date)
  const manual = groupBy(await em.find(Activity, range, { orderBy: { id: 'asc' } }), (row) => row.date)
  return {
    training: (date: string) =>
      trainingInputsOf(
        date,
        sources(date),
        (overrides.get(date) ?? []).map(({ activityCode, minutes }) => ({ code: activityCode, minutes })),
      ),
    activities: (date: string, kg: number | undefined, training: TrainingInputs) => dayActivitiesOf(training, kg, manual.get(date) ?? []),
  }
}

function dayActivitiesOf(training: TrainingInputs, kg: number | undefined, manual: ManualRow[]): DayActivity[] {
  const fromSets: DayActivity[] = fromTraining(training, kg)
  return [
    ...fromSets,
    ...manual.map((row): DayActivity => ({
      source: 'manual',
      id: row.id,
      code: row.code,
      description: byCode.get(row.code)?.description ?? String(row.code),
      met: byCode.get(row.code)?.met ?? 0,
      minutes: row.minutes,
      kcal: row.kcal,
      note: row.note,
      setMinutes: null,
      overridden: false,
    })),
  ]
}

export type NewActivity = { date: string; code: string; minutes: number; kcal: number; note: string }

/** Adds a manual activity (kcal as worked out by the caller); returns its id. */
export async function insertActivity(em: EntityManager, activity: NewActivity) {
  return Number(await em.insert(Activity, activity))
}

/** Adds many, a statement per batch; returns their ids in the order given. */
export async function insertActivities(em: EntityManager, activities: NewActivity[]) {
  const ids: number[] = []
  for (const batch of batches(activities)) ids.push(...(await em.insertMany(Activity, batch)).map(Number))
  return ids
}

/** Every manual activity's id, date and note. */
export const activityIdsAndDates = (em: EntityManager) => plainRows(em, Activity, {}, { fields: ['id', 'date', 'note'] })

/** Deletes a manual activity; an id no activity has deletes nothing. */
export async function deleteActivity(em: EntityManager, id: number) {
  const key = rowId(id)
  if (key !== undefined) await em.nativeDelete(Activity, { id: key })
}
