// The arithmetic of the waiting changes (writes.ts) in the day's diary and its energy: entries added, changed and moved,
// and every sum that follows from them, by the server's own rules (shared/).
import { fromTraining, manualCodes, plannedTraining } from '../../shared/activities/from-training.ts'
import { changedEntry as changeOf, InputError, snapshot, totals } from '../../shared/diary/rules.ts'
import { roundEaten } from '../../shared/energy.ts'
import { round } from '../../shared/food-data/item.ts'
import type { DiaryDay, DiaryEntry } from '../diary/diary-types.ts'
import type { Energy } from '../energy/nutrition-types.ts'

/** The real id of an entry created offline once it is known, else the id itself (queue.ts). */
type RealId = (id: number) => number

/** The entry as PUT /api/diary/:id answers it (shared/diary/rules.ts, from what the API sent); unchanged when the server would refuse the change. */
export function changedEntry(entry: DiaryEntry, body: Record<string, unknown>): DiaryEntry {
  try {
    const changed = changeOf(entry, body)
    const amount = changed.amount === null ? null : round(changed.amount)
    return { ...entry, ...changed, meal: (body.meal as DiaryEntry['meal']) ?? entry.meal, amount, nutrients: snapshot(changed.nutrients) }
  } catch (error) {
    if (error instanceof InputError) return entry
    throw error
  }
}

const allEntries = (day: DiaryDay) => day.meals.flatMap((meal) => meal.entries)

/** Adds an entry to its meal, unless the day has it already. */
export function addEntry(day: DiaryDay, entry: DiaryEntry | undefined, realId: RealId) {
  if (!entry || allEntries(day).some((e) => realId(e.id) === realId(entry.id))) return // already on the server (sent while this loaded)
  day.meals.find((meal) => meal.key === entry.meal)?.entries.push(entry)
}

/** Replaces the entry with what change makes of it (undefined deletes it); a changed meal moves it to the end of that meal. */
export function replaceEntry(day: DiaryDay, id: number, realId: RealId, change: (entry: DiaryEntry) => DiaryEntry | undefined) {
  const same = (e: DiaryEntry) => realId(e.id) === realId(id)
  const meal = day.meals.find((m) => m.entries.some(same))
  if (!meal) return
  const index = meal.entries.findIndex(same)
  const [entry] = meal.entries.splice(index, 1)
  const changed = change(entry)
  if (!changed) return
  if (changed.meal === meal.key) meal.entries.splice(index, 0, changed)
  else day.meals.find((m) => m.key === changed.meal)?.entries.push(changed)
}

/** The day once lay has changed its entries: the meals and the day summed again. day is a copy and may be changed. */
export function withDiaryChanges(day: DiaryDay, lay: (day: DiaryDay) => void): DiaryDay {
  lay(day)
  for (const meal of day.meals) meal.totals = totals(meal.entries)
  day.totals = totals(allEntries(day))
  return day
}

const kcalOf = (activities: { kcal: number | null }[]) => activities.reduce((sum, activity) => sum + (activity.kcal ?? 0), 0)

/**
 * The energy once lay has changed it (weigh-in, activities, what From training is counted from): From training and
 * Planned as the server works them out, eaten from the day's diary before and after the waiting changes (undefined:
 * never loaded, eaten stays), then target, left and the week moved by what changed. The target's base and deficit, and
 * the 7-day weight, stay the server's. energy is a copy and may be changed.
 */
export function withEnergyChanges(energy: Energy, date: string, lay: (energy: Energy) => void, diary?: { before: DiaryDay; after: DiaryDay }): Energy {
  const activitiesBefore = kcalOf(energy.activities)
  const plannedBefore = kcalOf(energy.planned ?? [])
  const trainingBefore = JSON.stringify(energy.training)
  const manualBefore = manualCodes(energy.activities).join()
  lay(energy)
  const rounded = <T extends { kcal: number | null }>(a: T) => ({ ...a, kcal: a.kcal === null ? null : Math.round(a.kcal) })
  const trainingChanged = energy.training && JSON.stringify(energy.training) !== trainingBefore
  if (trainingChanged) {
    const training = fromTraining(energy.training!, energy.weight?.kg).map(rounded)
    energy.activities = [...training, ...energy.activities.filter((a) => a.source === 'manual')]
  }
  // A copy of an older version has no Planned: it stays without. An activity logged (or removed) changes it too.
  if (energy.planned && energy.training && (trainingChanged || manualCodes(energy.activities).join() !== manualBefore))
    energy.planned = plannedTraining(energy.training, energy.weight?.kg, manualCodes(energy.activities)).map(rounded)
  if (!energy.ready) return energy

  const eatenBefore = energy.eaten.kcal
  if (diary && JSON.stringify(allEntries(diary.after)) !== JSON.stringify(allEntries(diary.before))) {
    // Eaten is the day's entries summed and rounded once, as the server does (adding the change of the rounded totals
    // to the rounded eaten rounded twice and could be 1 kcal off).
    const sums = { ...energy.eaten }
    for (const key of Object.keys(sums) as (keyof typeof sums)[]) sums[key] = allEntries(diary.after).reduce((sum, e) => sum + (e.nutrients[key] ?? 0), 0)
    energy.eaten = roundEaten(sums)
  }

  const activityChange = kcalOf(energy.activities) - activitiesBefore
  const plannedChange = kcalOf(energy.planned ?? []) - plannedBefore
  const target = Math.round(energy.target + (activityChange + plannedChange) * energy.activityShare)
  const targetChange = target - energy.target
  const eatenChange = energy.eaten.kcal - eatenBefore
  energy.activityKcal += activityChange
  energy.creditedActivityKcal = Math.round(energy.activityKcal * energy.activityShare)
  if (energy.plannedKcal !== undefined) {
    // The server's sum is of the unrounded kcal: nothing left planned is 0, not what rounding the items left over.
    energy.plannedKcal = energy.planned?.length ? energy.plannedKcal + plannedChange : 0
    energy.creditedPlannedKcal = Math.round(energy.plannedKcal * energy.activityShare)
  }
  energy.target = target
  energy.left = target - energy.eaten.kcal
  energy.week.target += targetChange
  energy.week.eaten += eatenChange
  energy.week.left = energy.week.target - energy.week.eaten
  const weekDay = energy.week.days.find((d) => d.date === date)
  if (weekDay) {
    weekDay.eaten = energy.eaten.kcal
    if (weekDay.target !== null) weekDay.target += targetChange
  }
  return energy
}
