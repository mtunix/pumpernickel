// The ONT import: a dry run that says what would happen (counts, date range, conflicts, profile values), and the
// import itself in one transaction. What an import does is decided once (actionsOf): the dry run counts those actions,
// the import carries them out. Every imported diary entry, activity and food is recorded in imported_items
// with its ONT key, so importing the same file again adds nothing. The rows themselves are written by the modules
// that own them (the diary, your foods, the weigh-ins, the activities), as the app's own routes write them, and the
// rows already there are read through them too.
// The table is in entities.ts, the routes in import.routes.ts.
import type { EntityManager } from '@mikro-orm/core'
import { activityIdsAndDates, compendium, compendiumActivity, deleteActivity, insertActivities } from '../activities/index.ts'
import {
  createFood,
  deleteEntry,
  entryIdsAndDates,
  insertEntries,
  keepIncomplete,
  setDaysComplete,
  yourFoodIds,
  type FoodInput,
  type NewEntry,
} from '../diary/index.ts'
import type { Nutrients } from '../../shared/food-data/item.ts'
import { batches, plainRows } from '../platform/orm-types.ts'
import { putWeighIns, weighIns } from '../body/index.ts'
import type { OntActivity, OntExport, OntIntake, OntRecipe, OntWeight } from './ont.ts'
import { ImportedItem } from './entities.ts'

export type Choice = 'skip' | 'replace'
export type ImportOptions = { diary: Choice; weights: Choice; activities: Choice; markComplete: boolean }

const now = () => new Date().toISOString()

type Kind = 'intake' | 'activity' | 'food' | 'weight'

/**
 * What earlier imports created for kind, by key: the row's id, or null when it is gone (and for weigh-ins, whose key is
 * their date). SQLite gives a new row the id of the last one when that was deleted, so a row there under the id may be
 * one of yours: isMade says whether it is the one the import made at importedAt.
 */
async function importedRows<T extends { id: number }>(em: EntityManager, kind: Kind, there: T[], isMade: (row: T, importedAt: string) => boolean) {
  const byId = new Map(there.map((row) => [row.id, row]))
  const rows = await plainRows(em, ImportedItem, { source: 'ont', kind }, { fields: ['key', 'rowId', 'importedAt'] })
  return new Map(
    rows.map(({ key, rowId, importedAt }) => {
      const row = byId.get(rowId!)
      return [key, row && isMade(row, importedAt) ? row.id : null]
    }),
  )
}

/** An import remembers a row after making it, so one made later than that is another's. */
const madeBefore = (row: { createdAt: string }, importedAt: string) => row.createdAt <= importedAt

/** How the note of every activity an import makes starts; an activity's note never changes. */
const activityNote = 'ONT: '

/** importedAt: never before the rows were made (madeBefore), whatever the clock does meanwhile. */
async function remember(em: EntityManager, kind: Kind, made: { key: string; rowId: number | null }[], importedAt = now()) {
  for (const batch of batches(made))
    await em.upsertMany(
      ImportedItem,
      batch.map((item) => ({ source: 'ont', kind, ...item, importedAt })),
    )
}

// Activities --------------------------------------------------------------------------------------------------

const stopWords = new Set(['general', 'effort', 'the', 'and', 'for', 'with', 'activity', 'activities', 'custom'])
const fallbackCodes: Record<string, string> = {
  bicycling: '01014', // Bicycling, general
  running: '12150', // Running
  dancing: '03070', // Contemporary dancing, general
  waterActivities: '18310', // Swimming, leisurely, general
  winterActivities: '19075', // Skiing, general
}
const fallbackCode = '02060' // Health club exercise, general

const words = (value: string) =>
  value
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((word) => word.length >= 3 && !stopWords.has(word))

/**
 * Our 2024 Compendium code for an ONT activity. ONT uses Compendium codes too, but partly from the 2011 edition,
 * where some codes meant something else (02080 rowing machine is "ski machine" in 2024). So ONT's code is taken when
 * the 2024 activity of that code names the same thing (its first word), else the 2024 activity sharing the most words
 * with ONT's name (closest MET on a tie), else a general one per ONT activity type. The kcal stay ONT's either way.
 */
export function matchActivity(activity: Pick<OntActivity, 'code' | 'name' | 'description' | 'mets' | 'type'>) {
  const nameWords = words(activity.name)
  const same = compendiumActivity(activity.code)
  if (same && nameWords.length && `${same.heading} ${same.description}`.toLowerCase().includes(nameWords[0])) return { code: same.code, exact: true }
  let best: { code: string; score: number; metGap: number } | undefined
  for (const candidate of compendium) {
    const haystack = `${candidate.heading} ${candidate.description}`.toLowerCase()
    const score = nameWords.filter((word) => haystack.includes(word)).length
    if (!score || !haystack.includes(nameWords[0])) continue
    const metGap = Math.abs(candidate.met - activity.mets)
    if (!best || score > best.score || (score === best.score && metGap < best.metGap)) best = { code: candidate.code, score, metGap }
  }
  return { code: best?.code ?? fallbackCodes[activity.type] ?? fallbackCode, exact: false }
}

// Foods -------------------------------------------------------------------------------------------------------

/** The food an intake belongs to (custom foods and recipes), or null for a snapshot-only entry (OFF, FDC, quick adds). */
function foodKeyOf(intake: OntIntake) {
  if (intake.source === 'recipe') return `recipe:${intake.code ?? intake.name}`
  if (intake.source === 'custom' && !intake.quickAdd) return `custom:${intake.code ?? intake.name}`
  return null
}

type NewFood = { key: string; name: string; brand: string | null; unit: 'g' | 'ml'; per100: Nutrients; serving: number | null; barcode: string | null }

/** The foods to create: ONT's recipes, and per custom food (or a recipe missing from user_recipes.json) its last logged version. */
function foodsOf(data: OntExport): NewFood[] {
  const foods = new Map<string, NewFood>()
  for (const recipe of data.recipes as OntRecipe[]) {
    const serving = recipe.servings && recipe.totalWeightG ? recipe.totalWeightG / recipe.servings : null
    foods.set(`recipe:${recipe.key}`, { key: `recipe:${recipe.key}`, name: recipe.name, brand: null, unit: 'g', per100: recipe.per100, serving, barcode: null })
  }
  for (const intake of data.intakes) {
    const key = foodKeyOf(intake)
    if (!key || (key.startsWith('recipe:') && foods.has(key))) continue
    const barcode = intake.code && /^\d{8,14}$/.test(intake.code) ? intake.code : null
    foods.set(key, { key, name: intake.name, brand: intake.brand, unit: intake.unit, per100: intake.per100, serving: intake.servingAmount, barcode })
  }
  return [...foods.values()]
}

/**
 * Your food for an ONT food, created as the food form creates one. Not through checkFood: ONT's values go in as
 * they are (a negative nutrient included), as before; only a missing kcal becomes 0. A barcode another food already
 * has stays with that food.
 */
function createOntFood(em: EntityManager, food: NewFood) {
  const input: FoodInput = {
    name: food.name,
    brand: food.brand,
    unit: food.unit,
    nutrients: { ...food.per100, kcal: food.per100.kcal ?? 0 },
    portions: food.serving ? [{ name: 'Serving', amount: food.serving }] : [],
    barcodes: food.barcode ? [food.barcode] : [],
    favourite: false,
    archived: false,
  }
  return createFood(em, input, { takenBarcodes: 'skip' })
}

/** The diary entry of an intake: a snapshot of ONT's nutrients. */
function entryOf(intake: OntIntake, foodId: number | null): NewEntry {
  // ONT's Quick add becomes ours (no amount); everything else keeps its amount, also without a food.
  const amount = intake.quickAdd || !(intake.amount > 0) ? null : intake.amount
  const portion = amount !== null && intake.servings ? { name: 'Serving', count: intake.servings } : null
  return {
    date: intake.date,
    meal: intake.meal,
    foodId,
    name: intake.name,
    brand: intake.brand,
    amount,
    unit: amount === null ? null : intake.unit,
    portionName: portion?.name ?? null,
    portionCount: portion?.count ?? null,
    nutrients: { ...intake.nutrients, kcal: intake.nutrients.kcal ?? 0 },
  }
}

// What an import does -----------------------------------------------------------------------------------------

/** What is there already: your rows, and those earlier imports made (importedRows). */
async function readState(em: EntityManager) {
  const entries = await entryIdsAndDates(em)
  const activities = await activityIdsAndDates(em)
  return {
    entries,
    activities,
    weighIns: new Map((await weighIns(em)).map((row) => [row.date, row.kg])),
    imported: {
      intakes: await importedRows(em, 'intake', entries, madeBefore),
      foods: await importedRows(em, 'food', await yourFoodIds(em), madeBefore),
      weights: await importedRows(em, 'weight', [], () => false),
      activities: await importedRows(em, 'activity', activities, (row) => row.note.startsWith(activityNote)),
    },
  }
}

type State = Awaited<ReturnType<typeof readState>>

/**
 * Of dated items, those to add: the ones never imported (one you deleted after importing it does not come back). A date
 * that gets some and has rows of yours, which no import made, is a clash: skip leaves its items out, replace removes
 * your rows.
 */
function datedActions<T extends { key: string; date: string }>(
  items: T[],
  imported: Map<string, number | null>,
  rows: { id: number; date: string }[],
  choice: Choice,
) {
  const fresh = items.filter((item) => !imported.has(item.key))
  const dates = new Set(fresh.map((item) => item.date))
  const made = new Set(imported.values())
  const yours = rows.filter((row) => dates.has(row.date) && !made.has(row.id))
  const clashes = new Set(yours.map((row) => row.date))
  return {
    add: choice === 'replace' ? fresh : fresh.filter((item) => !clashes.has(item.date)),
    remove: choice === 'replace' ? yours.map((row) => row.id) : [],
    conflictDates: [...clashes].sort(),
  }
}

/** Weights to store: new dates, and with replace those where you have another weight; dates imported before stay as they are now. */
function weightActions(weights: OntWeight[], state: State, choice: Choice) {
  const fresh = weights.filter((w) => !state.imported.weights.has(w.date))
  const isNew = (w: OntWeight) => !state.weighIns.has(w.date)
  const isChanged = (w: OntWeight) => !isNew(w) && Math.abs(state.weighIns.get(w.date)! - w.kg) > 1e-6
  return {
    put: fresh.filter((w) => isNew(w) || (choice === 'replace' && isChanged(w))),
    conflictDates: fresh.filter(isChanged).map((w) => w.date),
  }
}

/**
 * The foods to create, those the new entries need first: one never imported, needed or not (a recipe not logged, a food
 * of skipped entries); one deleted since only when a new entry needs it.
 */
function foodActions(data: OntExport, newIntakes: OntIntake[], state: State) {
  const foods = new Map(foodsOf(data).map((food) => [food.key, food]))
  const needed = new Set(newIntakes.map(foodKeyOf).filter((key) => key !== null))
  const { imported } = state
  const isThere = (key: string) => (imported.foods.get(key) ?? null) !== null
  const create = [...new Set([...needed, ...foods.keys()])].filter((key) => !imported.foods.has(key) || (needed.has(key) && !isThere(key)))
  return create.map((key) => foods.get(key)!)
}

type Choices = Pick<ImportOptions, 'diary' | 'weights' | 'activities'>

/** Everything an import of data does with these choices, given what is there: the one place that decides it. Pure. */
function actionsOf(data: OntExport, state: State, choices: Choices) {
  const { imported } = state
  const diary = datedActions(data.intakes, imported.intakes, state.entries, choices.diary)
  const activities = datedActions(data.activities, imported.activities, state.activities, choices.activities)
  const inDiary = new Set(diary.add)
  return {
    diary,
    foods: foodActions(data, diary.add, state),
    weights: weightActions(data.weights, state, choices.weights),
    activities: { ...activities, add: activities.add.map((activity) => ({ ...activity, match: matchActivity(activity) })) },
    // The days with entries of the export, from this import or an earlier one: those marked complete or incomplete.
    days: [...new Set(data.intakes.filter((intake) => inDiary.has(intake) || imported.intakes.has(intake.key)).map((intake) => intake.date))],
  }
}

// Dry run and import ------------------------------------------------------------------------------------------

/**
 * What an import would do with this export, without writing anything. The choices aren't made yet: it counts the import
 * that replaces every clash, and names the dates that clash (for the weights, counted apart from the new ones).
 */
export async function planImport(em: EntityManager, data: OntExport) {
  const state = await readState(em)
  const { diary, foods, weights, activities } = actionsOf(data, state, { diary: 'replace', weights: 'replace', activities: 'replace' })
  const allDates = [...data.intakes, ...data.weights, ...data.activities].map((item) => item.date).sort()
  const lastDay = data.trackedDays[data.trackedDays.length - 1]
  const lastWeight = data.weights[data.weights.length - 1]
  return {
    format: data.format,
    dayStartMinutes: data.dayStartMinutes,
    from: allDates[0] ?? null,
    to: allDates[allDates.length - 1] ?? null,
    diary: {
      total: data.intakes.length,
      new: diary.add.length,
      alreadyImported: data.intakes.length - diary.add.length,
      days: new Set(data.intakes.map((intake) => intake.date)).size,
      withFood: diary.add.filter((intake) => foodKeyOf(intake)).length,
      quickAdds: diary.add.filter((intake) => intake.quickAdd).length,
      newFoods: foods.length,
      conflictDates: diary.conflictDates,
    },
    weights: {
      total: data.weights.length,
      new: weights.put.length - weights.conflictDates.length,
      same: data.weights.length - weights.put.length, // incl. those imported before
      alreadyImported: data.weights.filter((w) => state.imported.weights.has(w.date)).length,
      conflictDates: weights.conflictDates,
    },
    activities: {
      total: data.activities.length,
      new: activities.add.length,
      alreadyImported: data.activities.length - activities.add.length,
      approximate: activities.add.filter((a) => !a.match.exact).map((a) => ({ name: a.name, ontCode: a.code, code: a.match.code })),
      conflictDates: activities.conflictDates,
    },
    // Shown only: ONT exports no height, birthday or PAL, but its goals and the last weight are a starting point.
    profile: {
      lastWeight: lastWeight ?? null,
      lastCalorieGoal: lastDay
        ? { date: lastDay.date, kcal: Math.round(lastDay.calorieGoal), proteinG: lastDay.proteinGoal, carbsG: lastDay.carbsGoal, fatG: lastDay.fatGoal }
        : null,
      goalSettings: data.goalSettings,
    },
  }
}

/** The items added with the ids of their rows, in the same order. */
const withRows = (items: { key: string }[], ids: number[]) => items.map(({ key }, i) => ({ key, rowId: ids[i] }))

/**
 * Imports the export: new items only; on a conflicting date per type keep ours (skip) or replace ours. All or nothing:
 * one transaction, through the modules' own functions (each nested one a savepoint in it).
 */
export async function runImport(em: EntityManager, data: OntExport, options: ImportOptions) {
  return em.transactional(async (em) => {
    const state = await readState(em)
    const { diary, foods, weights, activities, days } = actionsOf(data, state, options)

    for (const id of diary.remove) await deleteEntry(em, id)
    const foodIds = new Map(state.imported.foods)
    for (const food of foods) {
      const id = await createOntFood(em, food)
      foodIds.set(food.key, id)
      await remember(em, 'food', [{ key: food.key, rowId: id }])
    }
    const entries = diary.add.map((intake) => {
      const key = foodKeyOf(intake)
      return entryOf(intake, key ? foodIds.get(key)! : null)
    })
    const madeAt = now()
    await remember(em, 'intake', withRows(diary.add, await insertEntries(em, entries, madeAt)), madeAt)

    await putWeighIns(em, weights.put)
    await remember(
      em,
      'weight',
      weights.put.map(({ date }) => ({ key: date, rowId: null })), // the weigh-in is the one on its date
    )

    // Activities: ONT's minutes and kcal with the closest Compendium code.
    for (const id of activities.remove) await deleteActivity(em, id)
    const made = activities.add.map(({ date, name, description, minutes, kcal, match }) => ({
      date,
      code: match.code,
      minutes: minutes > 0 ? minutes : 1, // ONT's custom activity is a kcal figure without minutes; ours need some
      kcal,
      note: `${activityNote}${name}${description ? ` (${description})` : ''}`,
    }))
    await remember(em, 'activity', withRows(activities.add, await insertActivities(em, made)))

    // Day complete only on request: old logging may have gaps. Otherwise imported days without a mark are marked
    // incomplete, so they aren't completed automatically for being over (completePastDays).
    if (options.markComplete) await setDaysComplete(em, days, true)
    else await keepIncomplete(em, days)

    return {
      entries: diary.add.length,
      foods: foods.length,
      weights: weights.put.length,
      activities: activities.add.length,
      completeDays: options.markComplete ? days.length : 0,
      skippedDates: options.diary === 'skip' ? diary.conflictDates : [],
    }
  })
}
