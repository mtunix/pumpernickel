// The ONT import: a dry run that says what would happen (counts, date range, conflicts, profile values), and the
// import itself in one transaction. Every imported diary entry, activity and food is recorded in imported_items
// with its ONT key, so importing the same file again adds nothing. The rows themselves are written by the modules
// that own them (the diary, your foods, the weigh-ins, the activities), as the app's own routes write them.
import { defineEntity, p, type EntityManager } from '@mikro-orm/core'
import { Activity, compendium, compendiumActivity, deleteActivity, insertActivity } from '../activities/activities.ts'
import { deleteEntry, insertEntry, setDayComplete, type NewEntry } from '../diary/diary.ts'
import { DayStatus, DiaryEntry, Food } from '../diary/entities.ts'
import { createFood, type FoodInput } from '../diary/your-foods.ts'
import type { Nutrients } from '../../shared/food-data/item.ts'
import { plainRows } from '../platform/orm-types.ts'
import { putWeighIn, Weight } from '../weight.ts'
import type { OntActivity, OntExport, OntIntake, OntRecipe } from './ont.ts'
import { owner } from '../platform/owner.ts'

/** Rows created by an import, by the key they had in the source, so importing the same file again skips them. */
export const ImportedItem = defineEntity({
  name: 'ImportedItem',
  tableName: 'imported_items',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    source: p.text().primary(), // 'ont' (OpenNutriTracker)
    kind: p.text().primary(), // 'intake', 'activity', 'food' or 'weight'
    // The source's id (intake/activity id; custom:<code or name>, recipe:<id> for foods; the date for weights).
    key: p.text().primary(),
    // The row it made: diary_entries.id, activities.id or foods.id; NULL for a weigh-in, whose key is its date.
    rowId: p.integer().nullable(),
    importedAt: p.text(), // ISO timestamp
  },
  checks: [{ name: 'imported_items_kind_check', expression: "kind IN ('intake', 'activity', 'food', 'weight')" }],
})

export const importTables = ['imported_items']

export type Choice = 'skip' | 'replace'
export type ImportOptions = { diary: Choice; weights: Choice; activities: Choice; markComplete: boolean }

type Kind = 'intake' | 'activity' | 'food' | 'weight'

/**
 * The rows an earlier import created for kind, by key (the row's id; null for weigh-ins, whose key is their date).
 * With existing (foods), only those still there (a food deleted since is made again when a new entry needs it);
 * without, also the deleted ones, so an entry or activity you deleted after importing it does not come back.
 */
async function importedRows(em: EntityManager, kind: Kind, existing = false) {
  const rows = await plainRows(em, ImportedItem, { source: 'ont', kind }, { fields: ['key', 'rowId'] })
  const kept = existing ? new Set((await plainRows(em, Food, {}, { fields: ['id'] })).map((food) => food.id)) : undefined
  return new Map(rows.filter((row) => !kept || kept.has(row.rowId!)).map((row) => [row.key, row.rowId ?? null]))
}

async function remember(em: EntityManager, kind: Kind, key: string, rowId: number | null) {
  await em.upsert(ImportedItem, { source: 'ont', kind, key, rowId, importedAt: new Date().toISOString() })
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

// Dry run and import ------------------------------------------------------------------------------------------

/** Dates (sorted) of items that have something of ours (rows: every entry's or activity's id and date) that no import created. */
function datesWithOwnRows(rows: { id: number; date: string }[], dates: Set<string>, imported: Set<number | null>) {
  const result = new Set<string>()
  for (const row of rows) if (dates.has(row.date) && !imported.has(row.id)) result.add(row.date)
  return [...result].sort()
}

/** What an import would do with this export, without writing anything. */
export async function planImport(em: EntityManager, data: OntExport) {
  const intakeRows = await importedRows(em, 'intake')
  const activityRows = await importedRows(em, 'activity')
  const foodRows = await importedRows(em, 'food', true)
  const foodKeys = await importedRows(em, 'food')
  const newIntakes = data.intakes.filter((intake) => !intakeRows.has(intake.key))
  const newActivities = data.activities.filter((activity) => !activityRows.has(activity.key))
  const foods = foodsOf(data)
  const existingWeights = new Map((await plainRows(em, Weight, {}, { fields: ['date', 'kg'] })).map((row) => [row.date, row.kg]))
  // A weigh-in imported before is skipped, also when you changed or deleted it since.
  const weightKeys = await importedRows(em, 'weight')
  const notImported = data.weights.filter((w) => !weightKeys.has(w.date))
  const newWeights = notImported.filter((w) => !existingWeights.has(w.date))
  const changedWeights = notImported.filter((w) => existingWeights.has(w.date) && Math.abs(existingWeights.get(w.date)! - w.kg) > 1e-6)
  const allDates = [...data.intakes, ...data.weights, ...data.activities].map((item) => item.date).sort()
  const matched = newActivities.map((activity) => ({ activity, ...matchActivity(activity) }))
  const lastDay = data.trackedDays[data.trackedDays.length - 1]
  const lastWeight = data.weights[data.weights.length - 1]
  return {
    format: data.format,
    dayStartMinutes: data.dayStartMinutes,
    from: allDates[0] ?? null,
    to: allDates[allDates.length - 1] ?? null,
    diary: {
      total: data.intakes.length,
      new: newIntakes.length,
      alreadyImported: data.intakes.length - newIntakes.length,
      days: new Set(data.intakes.map((intake) => intake.date)).size,
      withFood: newIntakes.filter((intake) => foodKeyOf(intake)).length,
      quickAdds: newIntakes.filter((intake) => intake.quickAdd).length,
      // Never imported, or deleted since and needed by a new entry (see runImport).
      newFoods: foods.filter((food) => !foodKeys.has(food.key) || (!foodRows.has(food.key) && newIntakes.some((intake) => foodKeyOf(intake) === food.key)))
        .length,
      conflictDates: datesWithOwnRows(
        await plainRows(em, DiaryEntry, {}, { fields: ['id', 'date'] }),
        new Set(newIntakes.map((i) => i.date)),
        new Set(intakeRows.values()),
      ),
    },
    weights: {
      total: data.weights.length,
      new: newWeights.length,
      same: data.weights.length - newWeights.length - changedWeights.length, // incl. those imported before
      alreadyImported: data.weights.length - notImported.length,
      conflictDates: changedWeights.map((w) => w.date),
    },
    activities: {
      total: data.activities.length,
      new: newActivities.length,
      alreadyImported: data.activities.length - newActivities.length,
      approximate: matched.filter((m) => !m.exact).map((m) => ({ name: m.activity.name, ontCode: m.activity.code, code: m.code })),
      conflictDates: datesWithOwnRows(
        await plainRows(em, Activity, {}, { fields: ['id', 'date'] }),
        new Set(newActivities.map((a) => a.date)),
        new Set(activityRows.values()),
      ),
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

export type ImportPlan = Awaited<ReturnType<typeof planImport>>

/**
 * Imports the export: new items only; on a conflicting date per type keep ours (skip) or replace ours. All or nothing:
 * one transaction, through the modules' own functions (each nested one a savepoint in it).
 */
export async function runImport(em: EntityManager, data: OntExport, options: ImportOptions) {
  const plan = await planImport(em, data)
  return em.transactional(async (em) => {
    const result = { entries: 0, foods: 0, weights: 0, activities: 0, completeDays: 0, skippedDates: [] as string[] }
    const intakeRows = await importedRows(em, 'intake')
    const foodRows = await importedRows(em, 'food', true)
    const foodKeys = await importedRows(em, 'food')

    // Diary: the dates with entries of yours are skipped, or those entries deleted first.
    const conflicts = new Set(plan.diary.conflictDates)
    const ours = new Set(intakeRows.values())
    if (options.diary === 'replace')
      for (const date of conflicts)
        for (const row of await plainRows(em, DiaryEntry, { date }, { fields: ['id'], orderBy: { id: 'asc' } }))
          if (!ours.has(row.id)) await deleteEntry(em, row.id)
    const foods = new Map(foodsOf(data).map((food) => [food.key, food]))
    const foodId = async (key: string) => {
      if (!foodRows.has(key)) {
        foodRows.set(key, await createOntFood(em, foods.get(key)!))
        await remember(em, 'food', key, foodRows.get(key)!)
        result.foods++
      }
      return foodRows.get(key)!
    }
    const diaryDates = new Set<string>()
    for (const intake of data.intakes) {
      if (intakeRows.has(intake.key)) {
        diaryDates.add(intake.date)
        continue
      }
      if (options.diary === 'skip' && conflicts.has(intake.date)) continue
      const key = foodKeyOf(intake)
      await remember(em, 'intake', intake.key, await insertEntry(em, entryOf(intake, key ? await foodId(key) : null)))
      diaryDates.add(intake.date)
      result.entries++
    }
    if (options.diary === 'skip') result.skippedDates.push(...conflicts)
    // The other foods (recipes not logged, foods of skipped entries), unless an earlier import made them.
    for (const key of foods.keys()) if (!foodKeys.has(key)) await foodId(key)

    // Weights: new dates are added; a different weight on a date you have is kept or replaced; imported ones are skipped.
    const changed = new Set(plan.weights.conflictDates)
    const weightKeys = await importedRows(em, 'weight')
    for (const weight of data.weights) {
      if (weightKeys.has(weight.date)) continue
      const [exists] = await plainRows(em, Weight, { date: weight.date }, { fields: ['kg'] })
      if (exists && (!changed.has(weight.date) || options.weights === 'skip')) continue
      await putWeighIn(em, weight.date, weight.kg)
      await remember(em, 'weight', weight.date, null) // the weigh-in is the one on its date
      result.weights++
    }

    // Activities: ONT's minutes and kcal with the closest Compendium code.
    const activityRows = await importedRows(em, 'activity')
    const activityConflicts = new Set(plan.activities.conflictDates)
    const ourActivities = new Set(activityRows.values())
    if (options.activities === 'replace')
      for (const date of activityConflicts)
        for (const row of await plainRows(em, Activity, { date }, { fields: ['id'], orderBy: { id: 'asc' } }))
          if (!ourActivities.has(row.id)) await deleteActivity(em, row.id)
    for (const activity of data.activities) {
      if (activityRows.has(activity.key)) continue
      if (options.activities === 'skip' && activityConflicts.has(activity.date)) continue
      const { code } = matchActivity(activity)
      const note = `ONT: ${activity.name}${activity.description ? ` (${activity.description})` : ''}`
      // ONT's custom activity is a kcal figure without minutes; ours need some.
      const minutes = activity.minutes > 0 ? activity.minutes : 1
      await remember(em, 'activity', activity.key, await insertActivity(em, { date: activity.date, code, minutes, kcal: activity.kcal, note }))
      result.activities++
    }

    // Day complete only on request: old logging may have gaps. Otherwise imported days without a mark are marked
    // incomplete, so they aren't completed automatically for being over (completePastDays).
    for (const date of diaryDates)
      if (options.markComplete) {
        await setDayComplete(em, date, true)
        result.completeDays++
      } else if (!(await plainRows(em, DayStatus, { date }, { fields: ['date'] })).length) await setDayComplete(em, date, false)
    return result
  })
}
