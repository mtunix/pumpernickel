// Your foods in training.db: own foods, copies of reference foods and recipes, with portions and barcodes.
// /api/your-foods (list, create, change, archive, delete) and the "yours" hook of the food search.
import type { Express, Response } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { barcodeKey } from '../foods/database.ts'
import { kcalMismatch, nutrientKeys, type FoodItem, type Nutrients, type Portion, type Unit } from '../foods/item.ts'
import { queryWords, searchText } from '../foods/normalize.ts'
import type { YourFoods } from '../foods/routes.ts'
import { inTransaction } from '../transaction.ts'
import { updateRecipesWith } from './recipe-nutrients.ts'

export const foodSchema = `
  -- Your foods: own ones (from a label), copies of reference foods (made the first time one is logged; editing
  -- a copy is your correction, an import never touches it) and recipes (kind 'recipe', their ingredients in
  -- recipe_ingredients, see recipes.ts). Nutrients per 100 g or 100 ml of unit; NULL = not known.
  CREATE TABLE IF NOT EXISTS foods (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('own', 'copy', 'recipe')),
    ref_id TEXT UNIQUE, -- copies: the reference food ("bls:C133000", "off:4000417025005")
    name TEXT NOT NULL CHECK (name <> ''),
    brand TEXT,
    unit TEXT NOT NULL CHECK (unit IN ('g', 'ml')),
    kcal REAL NOT NULL CHECK (kcal >= 0),
    protein REAL,
    carbs REAL,
    sugar REAL,
    fat REAL,
    saturated_fat REAL,
    fibre REAL,
    salt REAL,
    favourite INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0, -- hidden from search and pickers; logged entries keep their snapshot
    created_at TEXT NOT NULL, -- ISO timestamp
    updated_at TEXT NOT NULL
  );
  -- Barcodes as typed; the same code with or without leading zeros (UPC-A / EAN-13) is one barcode.
  CREATE TABLE IF NOT EXISTS food_barcodes (
    barcode TEXT PRIMARY KEY,
    food_id INTEGER NOT NULL REFERENCES foods ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX IF NOT EXISTS food_barcodes_key ON food_barcodes (ltrim(barcode, '0'));
  CREATE INDEX IF NOT EXISTS food_barcodes_food ON food_barcodes (food_id);
  -- "1 Scheibe = 40 g": amount in the food's unit.
  CREATE TABLE IF NOT EXISTS food_portions (
    id INTEGER PRIMARY KEY,
    food_id INTEGER NOT NULL REFERENCES foods ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (name <> ''),
    amount REAL NOT NULL CHECK (amount > 0),
    position INTEGER NOT NULL,
    UNIQUE (food_id, name)
  );
`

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

// Per food: how often and when it was last logged, and the amount of that last entry. Subqueries per food (index
// diary_entries_food_date), so one food costs only its own entries, not a pass over the whole diary.
export const foodQuery = `
  SELECT f.*, (SELECT count(*) FROM diary_entries WHERE food_id = f.id) AS uses,
         (SELECT max(date) FROM diary_entries WHERE food_id = f.id) AS last_used,
         (SELECT count(DISTINCT recipe_id) FROM recipe_ingredients WHERE food_id = f.id) +
         (SELECT count(DISTINCT combo_id) FROM combo_items WHERE food_id = f.id) AS used_in,
         l.amount AS last_amount, l.portion_name AS last_portion_name, l.portion_count AS last_portion_count
  FROM foods f
  LEFT JOIN diary_entries l ON l.id = (SELECT id FROM diary_entries WHERE food_id = f.id AND amount IS NOT NULL
                                       ORDER BY date DESC, id DESC LIMIT 1)`

type FoodRow = Record<string, SQLInputValue>

function nutrientsOf(row: FoodRow): Nutrients {
  return Object.fromEntries(nutrientKeys.map((key, i) => [key, row[nutrientColumns[i]] as number | null])) as Nutrients
}

function toItem(db: DatabaseSync, row: FoodRow): YourFood {
  const id = Number(row.id)
  const nutrients = nutrientsOf(row)
  const portions = db
    .prepare('SELECT name, amount FROM food_portions WHERE food_id = ? ORDER BY position, id')
    .all(id) as Portion[]
  const barcodes = db
    .prepare('SELECT barcode FROM food_barcodes WHERE food_id = ? ORDER BY rowid')
    .all(id)
    .map((b) => String(b.barcode))
  return {
    id: `food:${id}`,
    source: String(row.kind),
    ...(row.ref_id ? { refId: String(row.ref_id) } : {}),
    name: String(row.name),
    brand: (row.brand as string | null) ?? null,
    barcodes,
    unit: row.unit as Unit,
    nutrients,
    portions,
    quantity: null,
    nutriscore: null,
    countries: [],
    popularity: Number(row.uses),
    kcalMismatch: kcalMismatch(nutrients, null),
    foodId: id,
    kind: row.kind as FoodKind,
    favourite: row.favourite === 1,
    archived: row.archived === 1,
    uses: Number(row.uses),
    usedIn: Number(row.used_in),
    lastUsed: (row.last_used as string | null) ?? null,
    last:
      row.last_amount === null
        ? null
        : {
            amount: Number(row.last_amount),
            portionName: (row.last_portion_name as string | null) ?? null,
            portionCount: (row.last_portion_count as number | null) ?? null,
          },
  }
}

export function foodById(db: DatabaseSync, id: number) {
  const row = db.prepare(`${foodQuery} WHERE f.id = ?`).get(id)
  return row ? toItem(db, row) : undefined
}

/** True when every query word is in the folded text; words under 3 letters must start a word (as in the food search). */
function matches(text: string, words: string[]) {
  const tokens = text.split(' ')
  return words.every((word) => (word.length >= 3 ? text.includes(word) : tokens.some((token) => token.startsWith(word))))
}

/** Most used first, then most recently used, then names starting with the first word, then shorter names. */
function byUse(firstWord = '') {
  return (a: FoodRow, b: FoodRow) =>
    Number(b.uses) - Number(a.uses) ||
    String(b.last_used ?? '').localeCompare(String(a.last_used ?? '')) ||
    Number(searchText(String(b.name)).startsWith(firstWord)) - Number(searchText(String(a.name)).startsWith(firstWord)) ||
    String(a.name).length - String(b.name).length
}

/** Your foods matching query (all when it is empty), ranked by use. Archived ones only with archived. */
export function searchYourFoods(db: DatabaseSync, query: string, options: { limit?: number; archived?: boolean } = {}) {
  const words = queryWords(query)
  const rows = db.prepare(`${foodQuery} WHERE f.archived = ?`).all(options.archived ? 1 : 0)
  return rows
    .filter((row) => matches(searchText(`${row.name} ${row.brand ?? ''}`), words))
    .sort(byUse(words[0]))
    .slice(0, options.limit ?? rows.length)
    .map((row) => toItem(db, row))
}

/** The hook for the food search (server/foods/routes.ts): your foods first, by use; barcodes of your foods first. */
export function yourFoodsHook(db: DatabaseSync): YourFoods {
  return {
    search: (query, limit) => searchYourFoods(db, query, { limit }),
    byBarcode(code) {
      const row = db
        .prepare(`${foodQuery} JOIN food_barcodes b ON b.food_id = f.id WHERE ltrim(b.barcode, '0') = ? AND f.archived = 0`)
        .get(barcodeKey(code))
      return row ? toItem(db, row) : null
    },
  }
}

/** Foods logged in meal in the 30 days before date, most often first; then other recently logged foods. Favourites apart. */
export function suggestions(db: DatabaseSync, meal: string, date: string, limit = 10) {
  const recent = db
    .prepare(
      `SELECT e.food_id AS id, sum(e.meal = ?) AS in_meal, max(e.date) AS last
       FROM diary_entries e JOIN foods f ON f.id = e.food_id
       WHERE f.archived = 0 AND e.date BETWEEN date(?, '-30 days') AND ?
       GROUP BY e.food_id
       ORDER BY in_meal DESC, last DESC, max(e.id) DESC
       LIMIT ?`,
    )
    .all(meal, date, date, limit)
    .map((row) => foodById(db, Number(row.id))!)
  const favourites = db
    .prepare(`${foodQuery} WHERE f.favourite = 1 AND f.archived = 0`)
    .all()
    .sort(byUse())
    .map((row) => toItem(db, row))
  return { favourites, recent }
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

export class InputError extends Error {}

/** Checks a food body; throws an InputError with a message for the user. */
export function checkFood(body: Partial<FoodInput>): FoodInput {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) throw new InputError('Enter a name.')
  if (body.unit !== 'g' && body.unit !== 'ml') throw new InputError('The unit is g or ml.')
  const nutrients = {} as Nutrients
  for (const key of nutrientKeys) {
    const value = body.nutrients?.[key] ?? null
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0))
      throw new InputError(`${key} must be a number of 0 or more.`)
    nutrients[key] = value
  }
  if (nutrients.kcal === null) throw new InputError('Enter the kcal per 100.')
  const portions = (body.portions ?? []).map((portion) => ({ name: String(portion.name ?? '').trim(), amount: portion.amount }))
  for (const portion of portions) {
    if (!portion.name) throw new InputError('Every portion needs a name.')
    if (typeof portion.amount !== 'number' || !(portion.amount > 0)) throw new InputError(`Enter the amount of "${portion.name}".`)
  }
  if (new Set(portions.map((p) => p.name)).size < portions.length) throw new InputError('Two portions have the same name.')
  const barcodes = [...new Set((body.barcodes ?? []).map((code) => String(code).trim()).filter(Boolean))]
  const bad = barcodes.find((code) => !/^\d{4,14}$/.test(code))
  if (bad) throw new InputError(`"${bad}" is not a barcode (4 to 14 digits).`)
  const brand = typeof body.brand === 'string' && body.brand.trim() ? body.brand.trim() : null
  return { name, brand, unit: body.unit, nutrients, portions, barcodes, favourite: !!body.favourite, archived: !!body.archived }
}

/** What to do with a barcode another food already has: refuse it (the food form), or leave it with that food. */
type TakenBarcodes = 'refuse' | 'skip'

/** Replaces a food's portions and barcodes. A barcode of another food (same digits without leading zeros) is refused or skipped. */
function setPortionsAndBarcodes(db: DatabaseSync, id: number, food: Pick<FoodInput, 'portions' | 'barcodes'>, taken: TakenBarcodes = 'refuse') {
  db.prepare('DELETE FROM food_portions WHERE food_id = ?').run(id)
  const insertPortion = db.prepare('INSERT INTO food_portions (food_id, name, amount, position) VALUES (?, ?, ?, ?)')
  food.portions.forEach((portion, i) => insertPortion.run(id, portion.name, portion.amount, i))
  db.prepare('DELETE FROM food_barcodes WHERE food_id = ?').run(id)
  for (const code of food.barcodes) {
    const owner = db
      .prepare("SELECT f.name FROM food_barcodes b JOIN foods f ON f.id = b.food_id WHERE ltrim(b.barcode, '0') = ?")
      .get(barcodeKey(code))
    if (owner && taken === 'skip') continue
    if (owner) throw new InputError(`Barcode ${code} already belongs to ${owner.name}.`)
    db.prepare('INSERT INTO food_barcodes (barcode, food_id) VALUES (?, ?)').run(code, id)
  }
}

const now = () => new Date().toISOString()

export type NewFoodOptions = {
  kind?: FoodKind // default 'own'
  refId?: string | null // copies: the reference food
  takenBarcodes?: TakenBarcodes // default: skipped for copies, refused otherwise
}

/**
 * Creates a food with its portions and barcodes; returns its id. Its own transaction, or part of the one open (a
 * recipe, the ONT import). food is not checked here: the routes pass it through checkFood first; the ONT import
 * builds it from the export (see import-ont/import.ts), which can hold values checkFood refuses (a negative nutrient).
 */
export function createFood(db: DatabaseSync, food: FoodInput, options: NewFoodOptions = {}) {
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
    setPortionsAndBarcodes(db, id, food, options.takenBarcodes ?? (kind === 'copy' ? 'skip' : 'refuse'))
    return id
  })
}

export function updateFood(db: DatabaseSync, id: number, food: FoodInput) {
  inTransaction(db, () => {
    db.prepare(
      `UPDATE foods SET name = ?, brand = ?, unit = ?, ${nutrientColumns.map((column) => `${column} = ?`).join(', ')},
                        favourite = ?, archived = ?, updated_at = ? WHERE id = ?`,
    ).run(food.name, food.brand, food.unit, ...nutrientKeys.map((key) => food.nutrients[key]), food.favourite ? 1 : 0, food.archived ? 1 : 0, now(), id)
    setPortionsAndBarcodes(db, id, food)
  })
}

/** Your copy of a reference food, made now if there is none yet (an archived copy is restored). */
export function copyOfRef(db: DatabaseSync, item: FoodItem) {
  const existing = db.prepare('SELECT id FROM foods WHERE ref_id = ?').get(item.id)
  if (existing) {
    db.prepare('UPDATE foods SET archived = 0 WHERE id = ?').run(existing.id)
    return Number(existing.id)
  }
  const portions = item.portions.filter((portion, i) => item.portions.findIndex((p) => p.name === portion.name) === i)
  const food = checkFood({ ...item, portions, favourite: false, archived: false })
  return createFood(db, food, { kind: 'copy', refId: item.id })
}

export function sendInputError(res: Response, error: unknown) {
  if (!(error instanceof InputError)) throw error
  res.status(400).json({ error: error.message })
}

export function registerFoodListRoutes(app: Express, db: DatabaseSync) {
  // ?q= filters (folded like the food search), ?archived=1 lists the archived ones instead.
  app.get('/api/your-foods', (req, res) => {
    res.json(searchYourFoods(db, String(req.query.q ?? ''), { archived: req.query.archived === '1' }))
  })

  app.get('/api/your-foods/:id', (req, res) => {
    const food = foodById(db, Number(req.params.id))
    if (food) res.json(food)
    else res.status(404).json({ error: 'No such food.' })
  })

  app.post('/api/your-foods', (req, res) => {
    try {
      const id = createFood(db, checkFood(req.body))
      res.status(201).json(foodById(db, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Takes the whole food or just the fields to change (e.g. { favourite: true } or { archived: false }).
  app.put('/api/your-foods/:id', (req, res) => {
    const id = Number(req.params.id)
    const current = foodById(db, id)
    if (!current) return res.status(404).json({ error: 'No such food.' })
    try {
      updateFood(db, id, checkFood({ ...current, ...req.body }))
      updateRecipesWith(db, id) // a recipe's nutrients always come from its ingredients
      res.json(foodById(db, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // A food that was logged, or is part of a recipe or combo, is archived instead (entries keep their snapshot
  // anyway, but stay linked; recipes and combos keep working with it).
  app.delete('/api/your-foods/:id', (req, res) => {
    const id = Number(req.params.id)
    const used = db
      .prepare(
        `SELECT EXISTS (SELECT 1 FROM diary_entries WHERE food_id = ?1) OR EXISTS (SELECT 1 FROM recipe_ingredients WHERE food_id = ?1)
                OR EXISTS (SELECT 1 FROM combo_items WHERE food_id = ?1) AS used`,
      )
      .get(id)!.used
    if (used) {
      db.prepare('UPDATE foods SET archived = 1, updated_at = ? WHERE id = ?').run(now(), id)
      return res.json({ archived: true })
    }
    db.prepare('DELETE FROM foods WHERE id = ?').run(id)
    res.status(204).end()
  })
}
