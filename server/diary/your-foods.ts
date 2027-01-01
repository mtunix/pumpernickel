// Your foods in training.db: own foods, copies of reference foods and recipes, with portions and barcodes.
// The "yours" hook of the food search; /api/your-foods (list, create, change, archive, delete) is in
// your-foods.routes.ts, the tables in entities.ts.
//
// Through the ORM (orm.ts). Rows are written with insert, nativeUpdate and nativeDelete and read as plain rows
// (plainRows in orm-types.ts: never merged with rows the EntityManager read before, so a food read again after it
// changed is read as it is now). How often and when a food was logged is worked out in TypeScript from its entries
// (no counts as strings, no dates as Postgres types). Text is ordered by the database or by compareText, as SQL did.
import { UniqueConstraintViolationException, type EntityManager, type FilterQuery, type InferEntity } from '@mikro-orm/core'
import { addDays, isDate } from '../../shared/dates.ts'
import { barcodeKey } from '../food-data/index.ts'
import { kcalMismatch, nutrientKeys, nutrientsOf, type FoodItem, type Nutrients, type Portion, type Unit } from '../../shared/food-data/item.ts'
import type { YourFoods } from '../food-data/index.ts'
import { requestEm } from '../platform/request-em.ts'
import { ComboItem, DiaryEntry, Food, FoodBarcode, FoodPortion, RecipeIngredient } from './entities.ts'
import { findFoods, InputError } from '../../shared/diary/rules.ts'
import { updateRecipesWith } from './recipe-nutrients.ts'
import { mealAmounts, mealScores, ranked, usualFoods, windowDays, type Amount, type Logged } from './suggest.ts'
import { t } from '../../shared/i18n/index.ts'
import { compareText, plainRows, rowId } from '../platform/orm-types.ts'

export type FoodKind = 'own' | 'copy' | 'recipe'

/** A food of yours as the API returns it: the search's FoodItem plus what only your foods have. */
export type YourFood = FoodItem & {
  foodId: number
  kind: FoodKind
  favourite: boolean
  archived: boolean
  uses: number // diary entries with this food
  usedIn: number // recipes and combos it is part of
  lastUsed: string | null // date of the last one
  last: Amount | null // how it was logged last, as it can be logged again
}

export type FoodRow = InferEntity<typeof Food>

/** How a food was used: its diary entries, the date of the last one, the last one with an amount, recipes and combos. */
type Use = { uses: number; lastUsed: string | null; usedIn: number; last: YourFood['last'] }

/**
 * The uses of the foods ids, from their own entries (index diary_entries_food_date), so a food costs only its own
 * entries. last: of the entries with an amount, the one of the latest date, of those the latest id.
 */
async function usesOf(em: EntityManager, ids: number[]): Promise<Map<number, Use>> {
  const uses = new Map<number, Use>(ids.map((id) => [id, { uses: 0, lastUsed: null, usedIn: 0, last: null }]))
  if (!ids.length) return uses
  const entries = await plainRows(em, DiaryEntry, { foodId: { $in: ids } }, { fields: ['id', 'foodId', 'date', 'amount', 'portionName', 'portionCount'] })
  const lastOf = new Map<number, (typeof entries)[number]>()
  for (const entry of entries) {
    const use = uses.get(entry.foodId!)!
    use.uses++
    if (use.lastUsed === null || compareText(entry.date, use.lastUsed) > 0) use.lastUsed = entry.date
    if (entry.amount === null || entry.amount === undefined) continue
    const last = lastOf.get(entry.foodId!)
    if (!last || compareText(entry.date, last.date) > 0 || (entry.date === last.date && entry.id > last.id)) lastOf.set(entry.foodId!, entry)
  }
  for (const [id, entry] of lastOf)
    uses.get(id)!.last = { amount: Number(entry.amount), portionName: entry.portionName ?? null, portionCount: entry.portionCount ?? null }
  // The recipes and the combos each food is in, each counted once.
  const ingredients = await plainRows(em, RecipeIngredient, { foodId: { $in: ids } }, { fields: ['recipeId', 'foodId'] })
  const items = await plainRows(em, ComboItem, { foodId: { $in: ids } }, { fields: ['comboId', 'foodId'] })
  const partOf = new Set([...ingredients.map((row) => `${row.foodId} r${row.recipeId}`), ...items.map((row) => `${row.foodId} c${row.comboId}`)])
  for (const key of partOf) uses.get(Number(key.split(' ')[0]))!.usedIn++
  return uses
}

/**
 * An amount as it was logged, to log again: in the food's unit when the food no longer has the portion (renamed or
 * removed since), which logging it would refuse.
 */
const offered = (logged: Amount, portions: Portion[]): Amount =>
  logged.portionName === null || portions.some((portion) => portion.name === logged.portionName)
    ? logged
    : { amount: logged.amount, portionName: null, portionCount: null }

/** The foods as the API returns them, in the order of rows; their portions and barcodes read for all of them at once. */
async function toItems(em: EntityManager, rows: FoodRow[], uses: Map<number, Use>): Promise<YourFood[]> {
  if (!rows.length) return []
  const ids = rows.map((row) => row.id)
  const portions = await plainRows(em, FoodPortion, { foodId: { $in: ids } }, { fields: ['foodId', 'name', 'amount'], orderBy: { position: 'asc', id: 'asc' } })
  const barcodes = await plainRows(em, FoodBarcode, { foodId: { $in: ids } }, { fields: ['foodId', 'barcode'], orderBy: { position: 'asc', barcode: 'asc' } })
  return rows.map((row) => {
    const id = row.id
    const use = uses.get(id)!
    const nutrients = nutrientsOf(row)
    const own = portions.filter((portion) => portion.foodId === id).map(({ name, amount }) => ({ name, amount }))
    return {
      id: `food:${id}`,
      source: row.kind,
      ...(row.refId ? { refId: row.refId } : {}),
      name: row.name,
      brand: row.brand ?? null,
      barcodes: barcodes.filter((barcode) => barcode.foodId === id).map((barcode) => barcode.barcode),
      unit: row.unit as Unit,
      nutrients,
      portions: own,
      quantity: null,
      nutriscore: null,
      countries: [],
      popularity: use.uses,
      alcohol: row.alcohol ?? null,
      kcalMismatch: kcalMismatch(nutrients, row.alcohol ?? null),
      foodId: id,
      kind: row.kind as FoodKind,
      favourite: row.favourite === 1,
      archived: row.archived === 1,
      uses: use.uses,
      usedIn: use.usedIn,
      lastUsed: use.lastUsed,
      last: use.last && offered(use.last, own),
    }
  })
}

/** The foods that match where, by id (the order SQLite read them in before). */
const foodRows = (em: EntityManager, where: FilterQuery<FoodRow>) => plainRows(em, Food, where, { orderBy: { id: 'asc' } })

/** The foods ids (a food that doesn't exist left out), by id. */
export async function foodsByIds(em: EntityManager, ids: number[]): Promise<Map<number, YourFood>> {
  const rows = ids.length ? await foodRows(em, { id: { $in: [...new Set(ids)] } }) : []
  const items = await toItems(
    em,
    rows,
    await usesOf(
      em,
      rows.map((row) => row.id),
    ),
  )
  return new Map(items.map((item) => [item.foodId, item]))
}

/** One of your foods; undefined for an id no food has (also 'abc', 1.5 or true from a request: rowId). */
export async function foodById(em: EntityManager, id: unknown) {
  const key = rowId(id)
  return key === undefined ? undefined : (await foodsByIds(em, [key])).get(key)
}

/** Foods as the search ranks them (shared/diary/rules.ts findFoods), each with its row. */
const usesFor = (rows: FoodRow[], uses: Map<number, Use>) =>
  rows.map((row) => ({ row, name: row.name, brand: row.brand ?? null, uses: uses.get(row.id)!.uses, lastUsed: uses.get(row.id)!.lastUsed }))

/** For a meal on a date: the search ranks your foods as the suggestions do, and takes the amount last logged in that meal. */
export type MealContext = { meal: string; date: string }

/**
 * Your foods matching query (all when it is empty), ranked by use; with forMeal by how likely they are in that meal
 * (suggest.ts mealScores; foods not logged lately keep the order by use, after the others). Archived ones only with archived.
 */
export async function searchYourFoods(em: EntityManager, query: string, options: { limit?: number; archived?: boolean; forMeal?: MealContext } = {}) {
  const rows = await foodRows(em, { archived: options.archived ? 1 : 0 })
  const uses = await usesOf(
    em,
    rows.map((row) => row.id),
  )
  const found = findFoods(usesFor(rows, uses), query)
  if (!options.forMeal)
    return toItems(
      em,
      found.slice(0, options.limit ?? rows.length).map(({ row }) => row),
      uses,
    )
  const { meal, date } = options.forMeal
  const entries = await loggedBefore(em, date)
  const scores = mealScores(entries, meal, date)
  const amounts = mealAmounts(entries, meal, date)
  const score = (row: FoodRow) => scores.get(row.id) ?? 0
  const best = found
    .sort((a, b) => score(b.row) - score(a.row)) // stable: equal scores keep the order by use
    .slice(0, options.limit ?? rows.length)
  return (
    await toItems(
      em,
      best.map(({ row }) => row),
      uses,
    )
  ).map((food) => inMeal(food, amounts))
}

/** Your copies of the reference foods refIds, the archived ones left out; with forMeal with the amount last logged in it. */
async function copiesOf(em: EntityManager, refIds: string[], forMeal?: MealContext): Promise<YourFood[]> {
  const rows = refIds.length ? await plainRows(em, Food, { refId: { $in: refIds }, archived: 0 }, { fields: ['id'] }) : []
  if (!rows.length) return []
  const copies = await foodsByIds(
    em,
    rows.map((row) => row.id),
  )
  if (!forMeal) return [...copies.values()]
  const amounts = mealAmounts(await loggedBefore(em, forMeal.date), forMeal.meal, forMeal.date)
  return [...copies.values()].map((food) => inMeal(food, amounts))
}

/**
 * The hook for the food search (server/food-data/foods.routes.ts): your foods first, by use; barcodes of your foods
 * first; your copy in place of its reference food.
 */
export function yourFoodsHook(): YourFoods {
  const forMeal = (context?: MealContext) => (context && isDate(context.date) ? context : undefined)
  return {
    search: (query, limit, context) => searchYourFoods(requestEm(), query, { limit, forMeal: forMeal(context) }),
    copiesOf: (refIds, context) => copiesOf(requestEm(), refIds, forMeal(context)),
    async byBarcode(code) {
      const em = requestEm()
      const [barcode] = await plainRows(em, FoodBarcode, { barcodeKey: barcodeKey(code) }, { fields: ['foodId'] })
      const food = barcode && (await foodById(em, barcode.foodId))
      return food && !food.archived ? food : null
    },
  }
}

/** A suggested food: last is how it was logged in the meal (else anywhere); steady = the same amount the last 3 times there. */
export type SuggestedFood = YourFood & { steady: boolean }

/**
 * The diary entries of the window before date (suggest.ts), by date and id; an entry counts with its food only while
 * the food is not archived (else like a quick add).
 */
async function loggedBefore(em: EntityManager, date: string): Promise<Logged[]> {
  const window = { $gte: addDays(date, -windowDays), $lte: date } // as SQLite's date(date, '-60 days') for a real date
  const fields = ['id', 'date', 'meal', 'foodId', 'amount', 'portionName', 'portionCount'] as const
  const rows = await plainRows(em, DiaryEntry, { date: window }, { fields: [...fields], orderBy: { date: 'asc', id: 'asc' } })
  const foodIds = [...new Set(rows.flatMap((row) => (row.foodId === null || row.foodId === undefined ? [] : [row.foodId])))]
  const kept = foodIds.length ? await plainRows(em, Food, { id: { $in: foodIds }, archived: 0 }, { fields: ['id'] }) : []
  const active = new Set(kept.map((row) => row.id))
  return rows.map((row) => ({
    id: row.id,
    date: row.date,
    meal: row.meal,
    foodId: row.foodId !== null && row.foodId !== undefined && active.has(row.foodId) ? row.foodId : null,
    amount: row.amount ?? null,
    portionName: row.portionName ?? null,
    portionCount: row.portionCount ?? null,
  }))
}

function inMeal(food: YourFood, amounts: ReturnType<typeof mealAmounts>): SuggestedFood {
  const there = amounts.get(food.foodId)
  return { ...food, last: there ? offered(there.last, food.portions) : food.last, steady: there?.steady ?? false }
}

/**
 * Before anything is typed, for a meal on a date: favourites; the foods most likely next (suggest.ts mealScores, the
 * ones already in the meal that day left out), each with the amount last logged in that meal; and the meal's usual
 * foods with their usual amounts.
 */
export async function suggestions(em: EntityManager, meal: string, date: string, limit = 10) {
  const entries = await loggedBefore(em, date)
  const amounts = mealAmounts(entries, meal, date)
  const recentIds = ranked(mealScores(entries, meal, date), entries).slice(0, limit)
  const usualOnes = usualFoods(entries, meal, date)
  const foods = await foodsByIds(em, [...recentIds, ...usualOnes.map(({ foodId }) => foodId)])
  const recent = recentIds.map((id) => inMeal(foods.get(id)!, amounts))
  const usual = usualOnes.map(({ foodId, amount }) => {
    const food = foods.get(foodId)!
    return { food, amount: offered(amount, food.portions) }
  })
  const rows = await foodRows(em, { favourite: 1, archived: 0 })
  const uses = await usesOf(
    em,
    rows.map((row) => row.id),
  )
  const favourites = await toItems(
    em,
    findFoods(usesFor(rows, uses), '').map(({ row }) => row),
    uses,
  )
  return { favourites, recent, usual }
}

/** The food body of POST/PUT /api/your-foods, checked. */
export type FoodInput = {
  name: string
  brand: string | null
  unit: Unit
  nutrients: Nutrients
  portions: Portion[]
  barcodes: string[]
  favourite: boolean
  archived: boolean
}

/** Checks a food body; throws an InputError with a message for the user. */
export function checkFood(body: Partial<FoodInput>): FoodInput {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) throw new InputError(t().diary.enterName)
  if (body.unit !== 'g' && body.unit !== 'ml') throw new InputError(t().diary.unit)
  const nutrients = {} as Nutrients
  for (const key of nutrientKeys) {
    const value = body.nutrients?.[key] ?? null
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) throw new InputError(`${key} must be a number of 0 or more.`)
    nutrients[key] = value
  }
  if (nutrients.kcal === null) throw new InputError(t().diary.kcalPer100)
  const portions = (body.portions ?? []).map((portion) => ({ name: String(portion.name ?? '').trim(), amount: portion.amount }))
  for (const portion of portions) {
    if (!portion.name) throw new InputError(t().diary.portionName)
    if (typeof portion.amount !== 'number' || !(portion.amount > 0)) throw new InputError(t().diary.portionAmount(portion.name))
  }
  if (new Set(portions.map((p) => p.name)).size < portions.length) throw new InputError(t().diary.samePortionNames)
  const codes = (body.barcodes ?? []).map((code) => String(code).trim()).filter(Boolean)
  const bad = codes.find((code) => !/^\d{4,14}$/.test(code))
  if (bad) throw new InputError(t().diary.notABarcode(bad))
  const barcodes = codes.filter((code, i) => codes.findIndex((other) => barcodeKey(other) === barcodeKey(code)) === i) // with leading zeros or without: one code
  const brand = typeof body.brand === 'string' && body.brand.trim() ? body.brand.trim() : null
  return { name, brand, unit: body.unit, nutrients, portions, barcodes, favourite: !!body.favourite, archived: !!body.archived }
}

/** What to do with a barcode another food already has: refuse it (the food form), or leave it with that food. */
type TakenBarcodes = 'refuse' | 'skip'

/**
 * Replaces a food's portions and barcodes (call inside a transaction). A barcode of another food (same digits without
 * leading zeros) is refused or skipped; the barcodes keep their order (position).
 */
async function setPortionsAndBarcodes(em: EntityManager, id: number, food: Pick<FoodInput, 'portions' | 'barcodes'>, taken: TakenBarcodes = 'refuse') {
  await em.nativeDelete(FoodPortion, { foodId: id })
  for (const [i, portion] of food.portions.entries()) await em.insert(FoodPortion, { foodId: id, name: portion.name, amount: portion.amount, position: i })
  await em.nativeDelete(FoodBarcode, { foodId: id })
  let position = 0
  for (const code of food.barcodes) {
    const [owner] = await plainRows(em, FoodBarcode, { barcodeKey: barcodeKey(code) }, { fields: ['foodId'] })
    if (owner && taken === 'skip') continue
    if (owner) {
      const [{ name, archived }] = await plainRows(em, Food, { id: owner.foodId }, { fields: ['name', 'archived'] })
      throw new InputError(archived ? t().diary.barcodeTakenArchived(code, name) : t().diary.barcodeTaken(code, name))
    }
    await em.insert(FoodBarcode, { barcode: code, foodId: id, barcodeKey: barcodeKey(code), position: position++ })
  }
}

const now = () => new Date().toISOString()

/** The id of each of your foods and when it was made. */
export const yourFoodIds = (em: EntityManager) => plainRows(em, Food, {}, { fields: ['id', 'createdAt'] })

export type NewFoodOptions = {
  kind?: FoodKind // default 'own'
  refId?: string | null // copies: the reference food
  alcohol?: number | null // copies: the reference food's, g per 100
  takenBarcodes?: TakenBarcodes // default: skipped for copies, refused otherwise
}

/**
 * Creates a food with its portions and barcodes; returns its id. Its own transaction, or a savepoint in the one em is
 * in (a recipe). food is not checked here: the routes pass it through checkFood first.
 */
export async function createFood(em: EntityManager, food: FoodInput, options: NewFoodOptions = {}) {
  const { kind = 'own', refId = null, alcohol = null } = options
  return em.transactional(async (em) => {
    const time = now()
    const id = await em.insert(Food, {
      kind,
      refId,
      name: food.name,
      brand: food.brand,
      unit: food.unit,
      ...food.nutrients,
      kcal: food.nutrients.kcal!, // checked by checkFood (a recipe starts with 0)
      alcohol,
      favourite: food.favourite ? 1 : 0,
      archived: food.archived ? 1 : 0,
      createdAt: time,
      updatedAt: time,
    })
    await setPortionsAndBarcodes(em, id, food, options.takenBarcodes ?? (kind === 'copy' ? 'skip' : 'refuse'))
    return id
  })
}

/**
 * Changes the fields of a food the body has (the others as current; unchecked, an InputError for what it refuses), and
 * the recipes it is in with it, both or neither: a recipe's nutrients always come from its ingredients.
 */
export async function changeFood(em: EntityManager, current: YourFood, body: Partial<FoodInput>) {
  const id = current.foodId
  const food = checkFood({ ...current, ...body })
  await em.transactional(async (em) => {
    const { name, brand, unit, nutrients } = food
    await em.nativeUpdate(
      Food,
      { id },
      { name, brand, unit, ...nutrients, kcal: nutrients.kcal!, favourite: food.favourite ? 1 : 0, archived: food.archived ? 1 : 0, updatedAt: now() },
    )
    await setPortionsAndBarcodes(em, id, food)
    await updateRecipesWith(em, id)
  })
}

/**
 * Deletes a food; one that was logged, or is part of a recipe or combo, is archived instead (entries keep their
 * snapshot anyway, but stay linked; recipes and combos keep working with it). An id no food has deletes nothing.
 */
export async function removeFood(em: EntityManager, foodId: number): Promise<'archived' | 'deleted'> {
  const id = rowId(foodId)
  if (id === undefined) return 'deleted'
  const { uses, usedIn } = (await usesOf(em, [id])).get(id)!
  if (uses || usedIn) {
    await em.nativeUpdate(Food, { id }, { archived: 1, updatedAt: now() })
    return 'archived'
  }
  await em.nativeDelete(Food, { id })
  return 'deleted'
}

/**
 * Your copy of a reference food, made now if there is none yet (an archived copy is restored). One that is there is
 * only read: a row written stays locked until the caller's transaction ends, and two saves could wait for each other.
 */
export async function copyOfRef(em: EntityManager, item: FoodItem) {
  const find = async () => (await plainRows(em, Food, { refId: item.id }, { fields: ['id', 'archived'] }))[0]
  const existing = await find()
  if (existing) {
    if (existing.archived) await em.nativeUpdate(Food, { id: existing.id }, { archived: 0 })
    return existing.id
  }
  const portions = item.portions.filter((portion, i) => item.portions.findIndex((p) => p.name === portion.name) === i)
  const food = checkFood({ ...item, portions, favourite: false, archived: false })
  try {
    return await createFood(em, food, { kind: 'copy', refId: item.id, alcohol: item.alcohol })
  } catch (error) {
    // Another device logged it for the first time at the same moment (only Postgres lets two write at once): its copy
    // is there now. createFood's own part of the transaction is undone, so the caller's goes on.
    const copy = error instanceof UniqueConstraintViolationException ? await find() : undefined
    if (!copy) throw error
    return copy.id
  }
}
