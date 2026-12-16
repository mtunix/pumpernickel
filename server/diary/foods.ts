// Your foods in training.db: own foods, copies of reference foods and recipes, with portions and barcodes.
// /api/your-foods (list, create, change, archive, delete) and the "yours" hook of the food search.
//
// Through the ORM (orm.ts). Rows are written with insert, nativeUpdate and nativeDelete and read as plain rows
// (plainRows in orm-types.ts: never merged with rows the EntityManager read before, so a food read again after it
// changed is read as it is now). How often and when a food was logged is worked out in TypeScript from its entries
// (no counts as strings, no dates as Postgres types). Text is ordered by the database or by compareText, as SQL did.
import type { Express, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import type { EntityManager, FilterQuery, InferEntity } from '@mikro-orm/core'
import { addDays, isDate } from '../dates.ts'
import { barcodeKey } from '../foods/database.ts'
import { kcalMismatch, nutrientKeys, type FoodItem, type Nutrients, type Portion, type Unit } from '../foods/item.ts'
import type { YourFoods } from '../foods/routes.ts'
import { requestEm } from '../request-em.ts'
import { inTransaction } from '../transaction.ts'
import { ComboItem } from './combos.ts'
import { DiaryEntry } from './diary.ts'
import { updateRecipesWith } from './recipe-nutrients.ts'
import { RecipeIngredient } from './recipes.ts'
import { findFoods, InputError } from './rules.ts'
import { mealAmounts, mealScores, ranked, usualFoods, windowDays, type Logged } from './suggest.ts'
import { t } from '../i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { compareText, FlagType, plainRows, RealType, rowId } from '../orm-types.ts'

/**
 * Your foods: own ones (from a label), copies of reference foods (made the first time one is logged; editing a copy is
 * your correction, an import never touches it) and recipes (kind 'recipe', their ingredients in recipe_ingredients, see
 * recipes.ts). Nutrients per 100 g or 100 ml of unit; NULL = not known.
 */
export const Food = defineEntity({
  name: 'Food',
  tableName: 'foods',
  properties: {
    id: p.integer().primary().autoincrement(),
    kind: p.text(), // 'own', 'copy' or 'recipe'
    refId: p.text().nullable().unique(), // copies: the reference food ("bls:C133000", "off:4000417025005")
    name: p.text(),
    brand: p.text().nullable(),
    unit: p.text(), // 'g' or 'ml'
    kcal: p.type(RealType),
    protein: p.type(RealType).nullable(),
    carbs: p.type(RealType).nullable(),
    sugar: p.type(RealType).nullable(),
    fat: p.type(RealType).nullable(),
    saturatedFat: p.type(RealType).nullable(),
    fibre: p.type(RealType).nullable(),
    salt: p.type(RealType).nullable(),
    favourite: p.type(FlagType).default(0),
    archived: p.type(FlagType).default(0), // hidden from search and pickers; logged entries keep their snapshot
    createdAt: p.text(), // ISO timestamp
    updatedAt: p.text(),
    recipeWeight: p.type(RealType).nullable(), // recipes: cooked weight in g; NULL = sum of the ingredients
    recipePortions: p.type(RealType).nullable(), // recipes: number of portions; NULL = none
  },
  checks: [
    { name: 'foods_kind_check', expression: "kind IN ('own', 'copy', 'recipe')" },
    { name: 'foods_name_check', expression: "name <> ''" },
    { name: 'foods_unit_check', expression: "unit IN ('g', 'ml')" },
    { name: 'foods_kcal_check', expression: 'kcal >= 0' },
    { name: 'foods_recipe_weight_check', expression: 'recipe_weight > 0' },
    { name: 'foods_recipe_portions_check', expression: 'recipe_portions > 0' },
  ],
})

/**
 * Barcodes as typed; the same code with or without leading zeros (UPC-A / EAN-13) is one barcode: barcodeKey is the
 * code without them (barcodeKey() in foods/database.ts), unique, and every write sets it. A food's barcodes are listed
 * in the order they were entered in (position; before that column, the order of their rowids, which Postgres lacks).
 */
export const FoodBarcode = defineEntity({
  name: 'FoodBarcode',
  tableName: 'food_barcodes',
  properties: {
    barcode: p.text().primary(),
    foodId: () => p.manyToOne(Food).mapToPk().fieldName('food_id').deleteRule('cascade').updateRule('no action'),
    barcodeKey: p.text().nullable().unique(), // NULL only without a barcode, which a row never is
    position: p.integer().default(0), // the order the food's barcodes were entered in (0, 1, …)
  },
  indexes: [{ name: 'food_barcodes_food', properties: ['foodId'] }],
})

/** "1 Scheibe = 40 g": amount in the food's unit. */
export const FoodPortion = defineEntity({
  name: 'FoodPortion',
  tableName: 'food_portions',
  properties: {
    id: p.integer().primary().autoincrement(),
    foodId: () => p.manyToOne(Food).mapToPk().fieldName('food_id').deleteRule('cascade').updateRule('no action'),
    name: p.text(),
    amount: p.type(RealType),
    position: p.integer(),
  },
  uniques: [{ properties: ['foodId', 'name'] }],
  checks: [
    { name: 'food_portions_name_check', expression: "name <> ''" },
    { name: 'food_portions_amount_check', expression: 'amount > 0' },
  ],
})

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
  last: { amount: number; portionName: string | null; portionCount: number | null } | null // how it was logged last
}

const snake = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
export const nutrientColumns = nutrientKeys.map(snake) // kcal, protein, …, saturated_fat, fibre, salt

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

function nutrientsOf(row: FoodRow): Nutrients {
  return Object.fromEntries(nutrientKeys.map((key) => [key, row[key] ?? null])) as Nutrients
}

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
    return {
      id: `food:${id}`,
      source: row.kind,
      ...(row.refId ? { refId: row.refId } : {}),
      name: row.name,
      brand: row.brand ?? null,
      barcodes: barcodes.filter((barcode) => barcode.foodId === id).map((barcode) => barcode.barcode),
      unit: row.unit as Unit,
      nutrients,
      portions: portions.filter((portion) => portion.foodId === id).map(({ name, amount }) => ({ name, amount })),
      quantity: null,
      nutriscore: null,
      countries: [],
      popularity: use.uses,
      kcalMismatch: kcalMismatch(nutrients, null),
      foodId: id,
      kind: row.kind as FoodKind,
      favourite: row.favourite === 1,
      archived: row.archived === 1,
      uses: use.uses,
      usedIn: use.usedIn,
      lastUsed: use.lastUsed,
      last: use.last,
    }
  })
}

/** The foods that match where, by id (the order SQLite read them in before). */
const foodRows = (em: EntityManager, where: FilterQuery<FoodRow>) => plainRows(em, Food, where, { orderBy: { id: 'asc' } })

/** The foods ids (a food that doesn't exist left out), by id. */
export async function foodsByIds(em: EntityManager, ids: number[]): Promise<Map<number, YourFood>> {
  const rows = ids.length ? await foodRows(em, { id: { $in: [...new Set(ids)] } }) : []
  const items = await toItems(em, rows, await usesOf(em, rows.map((row) => row.id)))
  return new Map(items.map((item) => [item.foodId, item]))
}

/** One of your foods; undefined for an id no food has (also 'abc' or 1.5 from a request, as SQLite found nothing). */
export async function foodById(em: EntityManager, id: number) {
  const key = rowId(id)
  return key === undefined ? undefined : (await foodsByIds(em, [key])).get(key)
}

/** Foods as the search ranks them (rules.ts findFoods), each with its row. */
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
  const uses = await usesOf(em, rows.map((row) => row.id))
  const found = findFoods(usesFor(rows, uses), query)
  if (!options.forMeal) return toItems(em, found.slice(0, options.limit ?? rows.length).map(({ row }) => row), uses)
  const { meal, date } = options.forMeal
  const entries = await loggedBefore(em, date)
  const scores = mealScores(entries, meal, date)
  const amounts = mealAmounts(entries, meal, date)
  const score = (row: FoodRow) => scores.get(row.id) ?? 0
  const best = found
    .sort((a, b) => score(b.row) - score(a.row)) // stable: equal scores keep the order by use
    .slice(0, options.limit ?? rows.length)
  return (await toItems(em, best.map(({ row }) => row), uses)).map((food) => inMeal(food, amounts))
}

/** The hook for the food search (server/foods/routes.ts): your foods first, by use; barcodes of your foods first. */
export function yourFoodsHook(): YourFoods {
  return {
    search: (query, limit, context) => searchYourFoods(requestEm(), query, { limit, forMeal: context && isDate(context.date) ? context : undefined }),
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
  return { ...food, last: there?.last ?? food.last, steady: there?.steady ?? false }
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
  const usual = usualOnes.map(({ foodId, amount }) => ({ food: foods.get(foodId)!, amount }))
  const rows = await foodRows(em, { favourite: 1, archived: 0 })
  const uses = await usesOf(em, rows.map((row) => row.id))
  const favourites = await toItems(em, findFoods(usesFor(rows, uses), '').map(({ row }) => row), uses)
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
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0))
      throw new InputError(`${key} must be a number of 0 or more.`)
    nutrients[key] = value
  }
  if (nutrients.kcal === null) throw new InputError(t().diary.kcalPer100)
  const portions = (body.portions ?? []).map((portion) => ({ name: String(portion.name ?? '').trim(), amount: portion.amount }))
  for (const portion of portions) {
    if (!portion.name) throw new InputError(t().diary.portionName)
    if (typeof portion.amount !== 'number' || !(portion.amount > 0)) throw new InputError(t().diary.portionAmount(portion.name))
  }
  if (new Set(portions.map((p) => p.name)).size < portions.length) throw new InputError(t().diary.samePortionNames)
  const barcodes = [...new Set((body.barcodes ?? []).map((code) => String(code).trim()).filter(Boolean))]
  const bad = barcodes.find((code) => !/^\d{4,14}$/.test(code))
  if (bad) throw new InputError(t().diary.notABarcode(bad))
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
      const [{ name }] = await plainRows(em, Food, { id: owner.foodId }, { fields: ['name'] })
      throw new InputError(t().diary.barcodeTaken(code, name))
    }
    await em.insert(FoodBarcode, { barcode: code, foodId: id, barcodeKey: barcodeKey(code), position: position++ })
  }
}

const now = () => new Date().toISOString()

export type NewFoodOptions = {
  kind?: FoodKind // default 'own'
  refId?: string | null // copies: the reference food
  takenBarcodes?: TakenBarcodes // default: skipped for copies, refused otherwise
}

/**
 * Creates a food with its portions and barcodes; returns its id. Its own transaction, or a savepoint in the one em is
 * in (a recipe). food is not checked here: the routes pass it through checkFood first.
 */
export async function createFood(em: EntityManager, food: FoodInput, options: NewFoodOptions = {}) {
  const { kind = 'own', refId = null } = options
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
      favourite: food.favourite ? 1 : 0,
      archived: food.archived ? 1 : 0,
      createdAt: time,
      updatedAt: time,
    })
    await setPortionsAndBarcodes(em, id, food, options.takenBarcodes ?? (kind === 'copy' ? 'skip' : 'refuse'))
    return id
  })
}

export async function updateFood(em: EntityManager, id: number, food: FoodInput) {
  await em.transactional(async (em) => {
    const { name, brand, unit, nutrients } = food
    await em.nativeUpdate(Food, { id }, { name, brand, unit, ...nutrients, kcal: nutrients.kcal!, favourite: food.favourite ? 1 : 0, archived: food.archived ? 1 : 0, updatedAt: now() })
    await setPortionsAndBarcodes(em, id, food)
  })
}

/** Your copy of a reference food, made now if there is none yet (an archived copy is restored). */
export async function copyOfRef(em: EntityManager, item: FoodItem) {
  const [existing] = await plainRows(em, Food, { refId: item.id }, { fields: ['id'] })
  if (existing) {
    await em.nativeUpdate(Food, { id: existing.id }, { archived: 0 })
    return existing.id
  }
  const portions = item.portions.filter((portion, i) => item.portions.findIndex((p) => p.name === portion.name) === i)
  const food = checkFood({ ...item, portions, favourite: false, archived: false })
  return createFood(em, food, { kind: 'copy', refId: item.id })
}

// TEMP(orm-port 1e): sync variants for import-ont/import.ts (createOntFood), remove when it is ported
/** As setPortionsAndBarcodes, on node:sqlite. */
function setPortionsAndBarcodesSync(db: DatabaseSync, id: number, food: Pick<FoodInput, 'portions' | 'barcodes'>, taken: TakenBarcodes) {
  db.prepare('DELETE FROM food_portions WHERE food_id = ?').run(id)
  const insertPortion = db.prepare('INSERT INTO food_portions (food_id, name, amount, position) VALUES (?, ?, ?, ?)')
  food.portions.forEach((portion, i) => insertPortion.run(id, portion.name, portion.amount, i))
  db.prepare('DELETE FROM food_barcodes WHERE food_id = ?').run(id)
  let position = 0
  for (const code of food.barcodes) {
    const owner = db
      .prepare('SELECT f.name FROM food_barcodes b JOIN foods f ON f.id = b.food_id WHERE b.barcode_key = ?')
      .get(barcodeKey(code))
    if (owner && taken === 'skip') continue
    if (owner) throw new InputError(t().diary.barcodeTaken(code, String(owner.name)))
    db.prepare('INSERT INTO food_barcodes (barcode, food_id, barcode_key, position) VALUES (?, ?, ?, ?)').run(code, id, barcodeKey(code), position++)
  }
}

/**
 * As createFood, on node:sqlite, as part of the ONT import's transaction. food is not checked: the import builds it
 * from the export (see import-ont/import.ts), which can hold values checkFood refuses (a negative nutrient).
 */
export function createFoodSync(db: DatabaseSync, food: FoodInput, options: NewFoodOptions = {}) {
  const { kind = 'own', refId = null } = options
  return inTransaction(db, () => {
    const time = now()
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO foods (kind, ref_id, name, brand, unit, ${nutrientColumns.join(', ')}, favourite, archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ${nutrientColumns.map(() => '?').join(', ')}, ?, ?, ?, ?)`,
      )
      .run(kind, refId, food.name, food.brand, food.unit, ...nutrientKeys.map((key) => food.nutrients[key]), food.favourite ? 1 : 0, food.archived ? 1 : 0, time, time)
    const id = Number(lastInsertRowid)
    setPortionsAndBarcodesSync(db, id, food, options.takenBarcodes ?? (kind === 'copy' ? 'skip' : 'refuse'))
    return id
  })
}

export function sendInputError(res: Response, error: unknown) {
  if (!(error instanceof InputError)) throw error
  res.status(400).json({ error: error.message })
}

/** Whether any row of entity matches where. */
const anyOf = async <T extends object>(em: EntityManager, entity: Parameters<typeof plainRows<T>>[1], where: FilterQuery<T>) =>
  (await plainRows(em, entity, where, { limit: 1 })).length > 0

export function registerFoodListRoutes(app: Express) {
  // ?q= filters (folded like the food search), ?archived=1 lists the archived ones instead.
  app.get('/api/your-foods', async (req, res) => {
    res.json(await searchYourFoods(requestEm(), String(req.query.q ?? ''), { archived: req.query.archived === '1' }))
  })

  app.get('/api/your-foods/:id', async (req, res) => {
    const food = await foodById(requestEm(), Number(req.params.id))
    if (food) res.json(food)
    else res.status(404).json({ error: t().diary.noSuchFood })
  })

  app.post('/api/your-foods', async (req, res) => {
    const em = requestEm()
    try {
      const id = await createFood(em, checkFood(req.body))
      res.status(201).json(await foodById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Takes the whole food or just the fields to change (e.g. { favourite: true } or { archived: false }).
  app.put('/api/your-foods/:id', async (req, res) => {
    const em = requestEm()
    const current = await foodById(em, Number(req.params.id))
    if (!current) return res.status(404).json({ error: t().diary.noSuchFood })
    const id = current.foodId
    try {
      await updateFood(em, id, checkFood({ ...current, ...req.body }))
      await updateRecipesWith(em, id) // a recipe's nutrients always come from its ingredients
      res.json(await foodById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // A food that was logged, or is part of a recipe or combo, is archived instead (entries keep their snapshot
  // anyway, but stay linked; recipes and combos keep working with it).
  app.delete('/api/your-foods/:id', async (req, res) => {
    const em = requestEm()
    const id = rowId(Number(req.params.id))
    if (id === undefined) return res.status(204).end() // no food has it: nothing to delete, as SQLite found nothing
    const used = (await anyOf(em, DiaryEntry, { foodId: id })) || (await anyOf(em, RecipeIngredient, { foodId: id })) || (await anyOf(em, ComboItem, { foodId: id }))
    if (used) {
      await em.nativeUpdate(Food, { id }, { archived: 1, updatedAt: now() })
      return res.json({ archived: true })
    }
    await em.nativeDelete(Food, { id })
    res.status(204).end()
  })
}
