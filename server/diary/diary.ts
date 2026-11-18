// The food diary: entries per date and meal, copying meals and days, day complete, suggestions, diary CSV.
import type { Express } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { csvField } from '../csv.ts'
import { addDays, isDate } from '../dates.ts'
import { nutrientKeys, round, type FoodItem, type Nutrients, type Portion } from '../foods/item.ts'
import { copyOfRef, foodById, InputError, nutrientColumns, registerFoodListRoutes, sendInputError, suggestions } from './foods.ts'
import { isMeal, meals, registerMealRoutes, type MealKey } from './meals.ts'

export const diarySchema = `
  -- What was eaten. Each entry keeps a snapshot of the nutrients of the eaten amount, so changing or archiving
  -- the food (or a new import) never changes a logged day. Quick adds have no food and no amount.
  CREATE TABLE IF NOT EXISTS diary_entries (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL, -- YYYY-MM-DD
    meal TEXT NOT NULL, -- breakfast | lunch | dinner | snacks (names in meal_names)
    food_id INTEGER REFERENCES foods ON DELETE SET NULL,
    name TEXT NOT NULL CHECK (name <> ''), -- the food's name when logged
    brand TEXT,
    amount REAL CHECK (amount > 0), -- in unit; NULL for a quick add
    unit TEXT CHECK (unit IN ('g', 'ml')),
    portion_name TEXT, -- logged as portions: amount = portion_count × that portion
    portion_count REAL,
    kcal REAL NOT NULL CHECK (kcal >= 0),
    protein REAL, -- grams in this entry; NULL = not known (counts as 0 in totals)
    carbs REAL,
    sugar REAL,
    fat REAL,
    saturated_fat REAL,
    fibre REAL,
    salt REAL,
    created_at TEXT NOT NULL, -- ISO timestamp
    sort INTEGER NOT NULL -- order within the date's meal
  );
  CREATE INDEX IF NOT EXISTS diary_entries_date ON diary_entries (date, meal, sort);
  CREATE INDEX IF NOT EXISTS diary_entries_food ON diary_entries (food_id);
  CREATE INDEX IF NOT EXISTS diary_entries_food_date ON diary_entries (food_id, date);
  -- "I logged everything on this day" (the adaptive TDEE only uses complete days).
  CREATE TABLE IF NOT EXISTS day_status (
    date TEXT PRIMARY KEY,
    complete INTEGER NOT NULL DEFAULT 0
  );
`

export const diaryTables = ['foods', 'food_barcodes', 'food_portions', 'meal_names', 'diary_entries', 'day_status']

/** What was eaten, as on a German label: kcal and grams (unknown values of the entries count as 0). */
export type Eaten = {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fibre: number
  sugar: number
  saturatedFat: number
  salt: number
}

export const noNutrients: Eaten = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 }
export { isDate } from '../dates.ts'
const now = () => new Date().toISOString()

type Row = Record<string, SQLInputValue>

/** The nutrient columns of a row, as stored. */
function nutrientsOf(row: Row): Nutrients {
  return Object.fromEntries(nutrientKeys.map((key, i) => [key, row[nutrientColumns[i]] as number | null])) as Nutrients
}

/** The same rounded for the API. */
function snapshotOf(row: Row): Nutrients {
  return Object.fromEntries(Object.entries(nutrientsOf(row)).map(([key, value]) => [key, value === null ? null : round(value)])) as Nutrients
}

/** Nutrients scaled by factor; unknown stays unknown. */
export function scale(nutrients: Nutrients, factor: number): Nutrients {
  return Object.fromEntries(nutrientKeys.map((key) => [key, nutrients[key] === null ? null : nutrients[key]! * factor])) as Nutrients
}

function sum(entries: { nutrients: Nutrients }[]): Eaten {
  const total = { ...noNutrients }
  for (const { nutrients } of entries) for (const key of nutrientKeys) total[key] += nutrients[key] ?? 0
  return Object.fromEntries(nutrientKeys.map((key) => [key, round(total[key], 1)])) as Eaten
}

/** Total nutrients of the entries per date from..to (both included, oldest first, every date listed). */
export function diaryTotals(db: DatabaseSync, from: string, to: string): ({ date: string } & Eaten)[] {
  const rows = db
    .prepare(
      `SELECT date, ${nutrientColumns.map((column) => `coalesce(sum(${column}), 0) AS ${column}`).join(', ')}
       FROM diary_entries WHERE date BETWEEN ? AND ? GROUP BY date`,
    )
    .all(from, to)
  const byDate = new Map(rows.map((row) => [row.date, row]))
  const days = []
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const row = byDate.get(date)
    days.push({ date, ...(row ? (snapshotOf(row) as Eaten) : noNutrients) })
  }
  return days
}

/** Dates from..to marked complete. */
export function completeDates(db: DatabaseSync, from: string, to: string) {
  return db
    .prepare('SELECT date FROM day_status WHERE complete = 1 AND date BETWEEN ? AND ? ORDER BY date')
    .all(from, to)
    .map((row) => String(row.date))
}

function toEntry(db: DatabaseSync, row: Row) {
  const portions = row.food_id
    ? (db.prepare('SELECT name, amount FROM food_portions WHERE food_id = ? ORDER BY position, id').all(row.food_id) as Portion[])
    : []
  return {
    id: Number(row.id),
    date: String(row.date),
    meal: row.meal as MealKey,
    foodId: row.food_id === null ? null : Number(row.food_id),
    quick: row.amount === null,
    name: String(row.name),
    brand: (row.brand as string | null) ?? null,
    amount: row.amount === null ? null : round(Number(row.amount)),
    unit: (row.unit as string | null) ?? null,
    portionName: (row.portion_name as string | null) ?? null,
    portionCount: (row.portion_count as number | null) ?? null,
    nutrients: snapshotOf(row),
    portions, // of the food now, for changing the amount
    createdAt: String(row.created_at),
  }
}

export type DiaryEntry = ReturnType<typeof toEntry>

export function entryById(db: DatabaseSync, id: number) {
  const row = db.prepare('SELECT * FROM diary_entries WHERE id = ?').get(id)
  return row ? toEntry(db, row) : undefined
}

/** The date's meals with their entries and totals, the day's totals and whether it is marked complete. */
export function diaryDay(db: DatabaseSync, date: string) {
  const entries = db
    .prepare('SELECT * FROM diary_entries WHERE date = ? ORDER BY sort, id')
    .all(date)
    .map((row) => toEntry(db, row))
  const complete = db.prepare('SELECT complete FROM day_status WHERE date = ?').get(date)?.complete === 1
  const dayMeals = meals(db).map((meal) => {
    const inMeal = entries.filter((entry) => entry.meal === meal.key)
    return { ...meal, entries: inMeal, totals: sum(inMeal) }
  })
  return { date, complete, meals: dayMeals, totals: sum(entries) }
}

function nextSort(db: DatabaseSync, date: string, meal: string) {
  return Number(db.prepare('SELECT coalesce(max(sort), 0) + 1 AS next FROM diary_entries WHERE date = ? AND meal = ?').get(date, meal)!.next)
}

export type NewEntry = {
  date: string
  meal: MealKey
  foodId: number | null
  name: string
  brand: string | null
  amount: number | null
  unit: string | null
  portionName: string | null
  portionCount: number | null
  nutrients: Nutrients
  comboId?: number | null // logged as part of a saved combo
}

/** Adds an entry at the end of its meal; returns its id. The routes, combos and the ONT import all log through here. */
export function insertEntry(db: DatabaseSync, entry: NewEntry) {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO diary_entries (date, meal, food_id, name, brand, amount, unit, portion_name, portion_count,
                                  ${nutrientColumns.join(', ')}, created_at, sort, combo_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ${nutrientColumns.map(() => '?').join(', ')}, ?, ?, ?)`,
    )
    .run(
      entry.date,
      entry.meal,
      entry.foodId,
      entry.name,
      entry.brand,
      entry.amount,
      entry.unit,
      entry.portionName,
      entry.portionCount,
      ...nutrientKeys.map((key) => entry.nutrients[key]),
      now(),
      nextSort(db, entry.date, entry.meal),
      entry.comboId ?? null,
    )
  return Number(lastInsertRowid)
}

export function deleteEntry(db: DatabaseSync, id: number) {
  db.prepare('DELETE FROM diary_entries WHERE id = ?').run(id)
}

/** Marks date complete (everything logged) or not. */
export function setDayComplete(db: DatabaseSync, date: string, complete: boolean) {
  db.prepare('INSERT INTO day_status (date, complete) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET complete = excluded.complete').run(
    date,
    complete ? 1 : 0,
  )
}

export const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

/**
 * The amount from a body: { amount } in the food's unit, or { portionName, portionCount } with a portion of the
 * food (or, when changing an entry, the portion it was logged with even if the food no longer has it).
 */
function amountFrom(body: Record<string, unknown>, portions: Portion[], logged?: { name: string; amount: number }) {
  if (typeof body.portionName === 'string' && body.portionName) {
    const count = body.portionCount ?? 1
    if (!positive(count)) throw new InputError('Enter how many portions.')
    const portion = portions.find((p) => p.name === body.portionName) ?? (logged?.name === body.portionName ? logged : undefined)
    if (!portion) throw new InputError(`The food has no portion "${body.portionName}".`)
    return { amount: portion.amount * count, portionName: portion.name, portionCount: count }
  }
  if (!positive(body.amount)) throw new InputError('Enter the amount.')
  return { amount: body.amount, portionName: null, portionCount: null }
}

/** A quick add's name and nutrients: kcal needed, macros optional. */
function quickFrom(body: Record<string, unknown>) {
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Quick add'
  const given = (body.nutrients ?? {}) as Partial<Nutrients>
  const nutrients = {} as Nutrients
  for (const key of nutrientKeys) {
    const value = given[key] ?? null
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0))
      throw new InputError(`${key} must be a number of 0 or more.`)
    nutrients[key] = value
  }
  if (nutrients.kcal === null) throw new InputError('Enter the kcal.')
  return { name, nutrients }
}

export type DiaryOptions = {
  refFood: (id: string) => Promise<FoodItem | null> // a reference food from foods.db (or live OFF)
}

export function registerDiaryRoutes(app: Express, db: DatabaseSync, options: DiaryOptions) {
  registerMealRoutes(app, db)
  registerFoodListRoutes(app, db)

  app.get('/api/days/:date/diary', (req, res) => {
    res.json(diaryDay(db, req.params.date))
  })

  /**
   * Logs a food: { meal, foodId | refId, amount | portionName + portionCount }, or a quick add
   * { meal, quick: { name, nutrients: { kcal, protein?, … } } }. A reference food is copied into your foods
   * the first time; later logs use the copy (with your corrections).
   */
  app.post('/api/days/:date/diary', async (req, res) => {
    const { date } = req.params
    const body = req.body ?? {}
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    if (!isMeal(body.meal)) return res.status(400).json({ error: 'Choose a meal.' })
    try {
      let entry: NewEntry
      if (body.quick) {
        const { name, nutrients } = quickFrom(body.quick)
        entry = { date, meal: body.meal, foodId: null, name, brand: null, amount: null, unit: null, portionName: null, portionCount: null, nutrients }
      } else {
        let foodId = Number(body.foodId)
        if (typeof body.refId === 'string') {
          const ref = await options.refFood(body.refId)
          if (!ref) return res.status(404).json({ error: 'This food could not be found.' })
          foodId = copyOfRef(db, ref)
        }
        const food = foodById(db, foodId)
        if (!food) return res.status(404).json({ error: 'No such food.' })
        const amount = amountFrom(body, food.portions)
        const nutrients = scale(food.nutrients, amount.amount / 100)
        entry = { date, meal: body.meal, foodId, name: food.name, brand: food.brand, unit: food.unit, ...amount, nutrients }
      }
      res.status(201).json(entryById(db, insertEntry(db, entry)))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  /**
   * Changes an entry: { meal?, amount? | portionName + portionCount? }; a quick add takes { meal?, name?, nutrients? }.
   * A new amount scales the entry's own snapshot, so a food changed since then does not change the entry.
   */
  app.put('/api/diary/:id', (req, res) => {
    const id = Number(req.params.id)
    const body = req.body ?? {}
    const row = db.prepare('SELECT * FROM diary_entries WHERE id = ?').get(id)
    if (!row) return res.status(404).json({ error: 'No such entry.' })
    if (body.meal !== undefined && !isMeal(body.meal)) return res.status(400).json({ error: 'Choose a meal.' })
    const entry = toEntry(db, row)
    try {
      let { name, portionName, portionCount } = entry
      let amount = row.amount as number | null // as stored, not rounded like entry.amount
      let nutrients = nutrientsOf(row)
      if (entry.quick) {
        if (body.name !== undefined || body.nutrients !== undefined) {
          const quick = quickFrom({ name: body.name ?? name, nutrients: { ...nutrients, ...body.nutrients } })
          ;({ name, nutrients } = quick)
        }
      } else if (body.amount !== undefined || body.portionName !== undefined) {
        const logged = entry.portionName ? { name: entry.portionName, amount: Number(row.amount) / entry.portionCount! } : undefined
        const changed = amountFrom(body, entry.portions, logged)
        nutrients = scale(nutrients, changed.amount / Number(row.amount))
        ;({ amount, portionName, portionCount } = changed)
      }
      const meal = body.meal ?? entry.meal
      const sort = meal === entry.meal ? Number(row.sort) : nextSort(db, entry.date, meal)
      db.prepare(
        `UPDATE diary_entries SET meal = ?, name = ?, amount = ?, portion_name = ?, portion_count = ?,
                                  ${nutrientColumns.map((column) => `${column} = ?`).join(', ')}, sort = ? WHERE id = ?`,
      ).run(meal, name, entry.quick ? null : Number(amount), portionName, portionCount, ...nutrientKeys.map((key) => nutrients[key]), sort, id)
      res.json(entryById(db, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  app.delete('/api/diary/:id', (req, res) => {
    deleteEntry(db, Number(req.params.id))
    res.status(204).end()
  })

  // Copies the entries of { from } (a date) to :date: all of them, or those of { meal } (into { toMeal }, default the same).
  app.post('/api/days/:date/diary/copy', (req, res) => {
    const { date } = req.params
    const { from, meal, toMeal = meal } = req.body ?? {}
    if (!isDate(date) || !isDate(from)) return res.status(400).json({ error: 'The dates must be YYYY-MM-DD.' })
    if ((meal !== undefined && !isMeal(meal)) || (toMeal !== undefined && !isMeal(toMeal)))
      return res.status(400).json({ error: 'Choose a meal.' })
    const rows = db
      .prepare(`SELECT * FROM diary_entries WHERE date = ? ${meal ? 'AND meal = ?' : ''} ORDER BY meal, sort, id`)
      .all(...(meal ? [from, meal] : [from]))
    for (const row of rows) {
      const entry = toEntry(db, row)
      insertEntry(db, { ...entry, date, meal: toMeal ?? entry.meal, amount: row.amount as number | null, nutrients: nutrientsOf(row) })
    }
    res.json({ copied: rows.length, day: diaryDay(db, date) })
  })

  app.get('/api/days/:date/status', (req, res) => {
    const complete = db.prepare('SELECT complete FROM day_status WHERE date = ?').get(req.params.date)?.complete === 1
    res.json({ date: req.params.date, complete })
  })

  app.put('/api/days/:date/status', (req, res) => {
    const { date } = req.params
    if (!isDate(date) || typeof req.body?.complete !== 'boolean') return res.status(400).json({ error: 'Send { complete: true | false }.' })
    setDayComplete(db, date, req.body.complete)
    res.json({ date, complete: req.body.complete })
  })

  // Before anything is typed in the add sheet: favourites, and foods logged recently (in ?meal first) up to ?date.
  app.get('/api/diary/suggestions', (req, res) => {
    const meal = String(req.query.meal ?? '')
    const date = String(req.query.date ?? '')
    if (!isMeal(meal) || !isDate(date)) return res.status(400).json({ error: 'Send ?meal= and ?date=.' })
    res.json(suggestions(db, meal, date))
  })

  // One row per entry, for spreadsheets.
  app.get('/api/export-diary.csv', (_req, res) => {
    const names = new Map(meals(db).map((meal) => [meal.key, meal.name]))
    const rows = db.prepare('SELECT * FROM diary_entries ORDER BY date, meal, sort, id').all()
    const order = [...names.keys()]
    rows.sort((a, b) => String(a.date).localeCompare(String(b.date)) || order.indexOf(a.meal as MealKey) - order.indexOf(b.meal as MealKey))
    const lines = [
      ['date', 'meal', 'food', 'brand', 'amount', 'unit', 'portion', 'portions', 'kcal', 'protein g', 'carbs g', 'sugar g', 'fat g', 'saturated fat g', 'fibre g', 'salt g'],
    ]
    for (const row of rows) {
      const entry = toEntry(db, row)
      lines.push(
        [
          entry.date,
          names.get(entry.meal) ?? entry.meal,
          entry.name,
          entry.brand ?? '',
          entry.amount ?? '',
          entry.unit ?? '',
          entry.portionName ?? '',
          entry.portionCount ?? '',
          ...nutrientKeys.map((key) => entry.nutrients[key] ?? ''),
        ].map(String),
      )
    }
    res
      .attachment(`training-diary-${new Date().toISOString().slice(0, 10)}.csv`)
      .type('text/csv')
      .send(lines.map((fields) => fields.map(csvField).join(',')).join('\n') + '\n')
  })
}
