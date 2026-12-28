// The arithmetic of the waiting changes (writes.ts) in the day's diary and its energy: entries added, changed and moved,
// and every sum that follows from them, by the server's own rules (shared/).
import { addDays } from '../../shared/dates.ts'
import { dayActivities, dayEnergy, rounded, weekLine } from '../../shared/day-energy.ts'
import { changedEntry as changeOf, InputError, noNutrients, snapshot, totals, type Eaten } from '../../shared/diary/rules.ts'
import { roundEaten } from '../../shared/energy.ts'
import { nutrientKeys, round } from '../../shared/food-data/item.ts'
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
function addEntry(day: DiaryDay, entry: DiaryEntry, realId: RealId) {
  if (allEntries(day).some((e) => realId(e.id) === realId(entry.id))) return // already on the server (sent while this loaded)
  day.meals.find((meal) => meal.key === entry.meal)?.entries.push(entry)
}

/** Lays entries logged on a date over a day's diary: that day has them, the day after can copy their meals. */
export function logEntries(day: DiaryDay, date: string, logged: string, entries: DiaryEntry[], realId: RealId) {
  if (logged === date) for (const entry of entries) addEntry(day, entry, realId)
  if (addDays(logged, 1) === date && day.copyable)
    day.copyable = day.meals.map(({ key }) => key).filter((key) => day.copyable!.includes(key) || entries.some(({ meal }) => meal === key))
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

/** What was eaten on the day: its entries summed to 2 decimals, as the server does (a sum of 100.5 is 100.49999999999999 before). */
function eatenOf(day: DiaryDay): Eaten {
  const sums = { ...noNutrients }
  for (const { nutrients } of allEntries(day)) for (const key of nutrientKeys) sums[key] += nutrients[key] ?? 0
  return snapshot(sums) as Eaten
}

/**
 * The energy once lay has changed what it is worked out from: the weigh-in, the manual activities, what From training is
 * counted from. The day's diary before and after the waiting changes gives eaten (undefined: never loaded, eaten stays).
 * Then everything is worked out as the server does (shared/day-energy.ts) and the shown day's part of the week follows.
 * The 7-day weight, the goal forecast and the week's other days stay the server's. A copy saved by an older version has
 * no inputs: its activities, Planned, eaten and left follow, its target, macros and limits stay as loaded. energy is a
 * copy and may be changed.
 */
export function withEnergyChanges(energy: Energy, date: string, lay: (energy: Energy) => void, diary?: { before: DiaryDay; after: DiaryDay }): Energy {
  const inputs = energy.ready ? energy.inputs : undefined
  // The activities show rounded kcal, their sum is of the unrounded.
  for (const activity of energy.activities) if (activity.source === 'manual') activity.kcal = inputs?.manualKcal[activity.id!] ?? activity.kcal
  lay(energy)
  const { training } = energy
  const manual = energy.activities.filter((activity) => activity.source === 'manual')

  if (training) {
    const { activities, planned } = dayActivities({ training, kg: energy.weight?.kg, manual })
    energy.activities = activities
    if (energy.planned) energy.planned = planned // (a copy from before Planned stays without)
  } else energy.activities = rounded(energy.activities) // (a copy from before training: From training stays as loaded)
  if (!energy.ready) return energy

  // Eaten is summed again only when a change is in the diary: the server sums what it stored, not what it sent.
  const eatenChanged = diary && JSON.stringify(allEntries(diary.after)) !== JSON.stringify(allEntries(diary.before))
  const eaten = eatenChanged ? eatenOf(diary.after) : energy.eaten
  if (training && inputs) {
    const { formulaBase: _history, pace: _checkIn, ...numbers } = dayEnergy({ date, settings: inputs.settings, kg: energy.weight.kg, training, manual, eaten })
    Object.assign(energy, numbers)
    inputs.manualKcal = Object.fromEntries(manual.map(({ id, kcal }) => [id, kcal])) // (of the activities it shows now, so that the answer agrees with itself)
  } else {
    energy.eaten = roundEaten(eaten)
    energy.left = energy.target - energy.eaten.kcal
  }
  const { target } = energy
  const days = energy.week.days.map((day) => (day.date === date ? { date, target, eaten: energy.eaten.kcal } : day))
  energy.week = { ...energy.week, ...weekLine(days) }
  return energy
}
