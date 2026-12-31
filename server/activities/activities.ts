// Activities: the Compendium search, manual activities per date, and "From training" (done sets → minutes → kcal).
// The tables are in entities.ts, the routes in activities.routes.ts.
import { localDate } from '../../shared/dates.ts'
import { trainingSourcesFrom } from '../training/index.ts'
import { curatedCodes } from './curated.ts'
import type { TrainingInputs } from '../../shared/activities/from-training.ts'
import { activitiesDone, type DayActivity } from '../../shared/day-energy.ts'
import type { EntityManager } from '@mikro-orm/core'
import { batches, groupBy, plainRows, rowId } from '../platform/orm-types.ts'
import { Activity, TrainingMinutes } from './entities.ts'
import compendium2024 from './compendium-2024.json' with { type: 'json' }

export type CompendiumActivity = { code: string; met: number; heading: string; description: string }

export const compendium: CompendiumActivity[] = compendium2024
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

/** What date's "From training" is worked out from; its plan's sessions still to come count as Planned only on today (the server's date). */
function trainingInputsOf(date: string, sources: TrainingInputs['sources'], overrides: TrainingInputs['overrides']): TrainingInputs {
  const codes: TrainingInputs['codes'] = {}
  for (const code of [...sources.map((s) => s.code), ...overrides.map((o) => o.code)]) {
    const activity = byCode.get(code)
    if (activity) codes[code] = { description: activity.description, met: activity.met }
  }
  return { sources, overrides, codes, planned: date === localDate() }
}

type ManualRow = { id: number; code: string; minutes: number; kcal: number; note: string }

/**
 * What is known of the activities of every date from..to, read at once. Per date: training, what its "From training" is
 * worked out from (the exercises' sets, minutes set by hand, their activities), manual, the ones logged by hand, and
 * activities, both, with the training's kcal at the weight given. All kcal are unrounded.
 */
export async function activitiesFrom(em: EntityManager, from: string, to: string) {
  const range = { date: { $gte: from, $lte: to } }
  const sources = await trainingSourcesFrom(em, from, to)
  const overrides = groupBy(await em.find(TrainingMinutes, range, { orderBy: { date: 'asc', activityCode: 'asc' } }), (row) => row.date)
  const manual = groupBy(await em.find(Activity, range, { orderBy: { id: 'asc' } }), (row) => row.date)
  const manualOn = (date: string) => (manual.get(date) ?? []).map(manualActivity)
  return {
    training: (date: string) =>
      trainingInputsOf(
        date,
        sources(date),
        (overrides.get(date) ?? []).map(({ activityCode, minutes }) => ({ code: activityCode, minutes })),
      ),
    manual: manualOn,
    activities: (date: string, kg: number | undefined, training: TrainingInputs) => activitiesDone({ training, kg, manual: manualOn(date) }),
  }
}

const manualActivity = (row: ManualRow): DayActivity => ({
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
})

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

/** Deletes many manual activities, a statement per batch. */
export async function deleteActivities(em: EntityManager, ids: number[]) {
  for (const batch of batches(ids)) await em.nativeDelete(Activity, { id: { $in: batch } })
}

/** Sets the minutes of a training activity on a date by hand, in place of those worked out from the sets. */
export async function setTrainingMinutes(em: EntityManager, date: string, activityCode: string, minutes: number) {
  await em.upsert(TrainingMinutes, { date, activityCode, minutes })
}

/** Takes minutes set by hand back: those worked out from the sets count again. */
export async function clearTrainingMinutes(em: EntityManager, date: string, activityCode: string) {
  await em.nativeDelete(TrainingMinutes, { date, activityCode })
}
