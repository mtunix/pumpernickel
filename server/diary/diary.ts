// The food diary: entries per date and meal, copying meals and days, day complete, suggestions, diary CSV.
//
// Through the ORM (orm.ts), as foods.ts: rows are written with insert, nativeUpdate and nativeDelete and read as plain
// rows. A date in a request that is no date (YYYY-MM-DD) finds no entries and no mark without asking the database:
// SQLite found none for it either (every stored date is one), and Postgres would refuse it for its date column.
import type { Express } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { csvField } from '../csv.ts'
import { addDays, isDate, localDate } from '../dates.ts'
import { nutrientKeys, round, type FoodItem, type Nutrients, type Portion } from '../foods/item.ts'
import type { Orm } from '../orm.ts'
import { requestEm } from '../request-em.ts'
import { inTransaction } from '../transaction.ts'
import { copyOfRef, Food, FoodPortion, foodById, nutrientColumns, registerFoodListRoutes, sendInputError, suggestions } from './foods.ts'
import { isMeal, meals, registerMealRoutes, type MealKey } from './meals.ts'
import { amountFrom, changedEntry, noNutrients, quickFrom, scale, snapshot, totals, type Eaten } from './rules.ts'
import { t } from '../i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, FlagType, plainRows, RealType, rowId, sqliteSum } from '../orm-types.ts'
import { Combo } from './combos.ts'

/**
 * What was eaten. Each entry keeps a snapshot of the nutrients of the eaten amount, so changing or archiving the food
 * (or a new import) never changes a logged day. Quick adds have no food and no amount.
 */
export const DiaryEntry = defineEntity({
  name: 'DiaryEntry',
  tableName: 'diary_entries',
  properties: {
    id: p.integer().primary().autoincrement(),
    date: p.type(DayType), // YYYY-MM-DD
    meal: p.text(), // breakfast | lunch | dinner | snacks (names in meal_names)
    foodId: () => p.manyToOne(Food).mapToPk().fieldName('food_id').nullable().deleteRule('set null').updateRule('no action'),
    name: p.text(), // the food's name when logged
    brand: p.text().nullable(),
    amount: p.type(RealType).nullable(), // in unit; NULL for a quick add
    unit: p.text().nullable(), // 'g' or 'ml'
    portionName: p.text().nullable(), // logged as portions: amount = portionCount × that portion
    portionCount: p.type(RealType).nullable(),
    kcal: p.type(RealType),
    protein: p.type(RealType).nullable(), // grams in this entry; NULL = not known (counts as 0 in totals)
    carbs: p.type(RealType).nullable(),
    sugar: p.type(RealType).nullable(),
    fat: p.type(RealType).nullable(),
    saturatedFat: p.type(RealType).nullable(),
    fibre: p.type(RealType).nullable(),
    salt: p.type(RealType).nullable(),
    createdAt: p.text(), // ISO timestamp
    sort: p.integer(), // order within the date's meal
    comboId: () => p.manyToOne(Combo).mapToPk().fieldName('combo_id').nullable().deleteRule('set null').updateRule('no action'), // logged as part of this combo
  },
  indexes: [
    { name: 'diary_entries_date', properties: ['date', 'meal', 'sort'] },
    { name: 'diary_entries_food', properties: ['foodId'] },
    { name: 'diary_entries_food_date', properties: ['foodId', 'date'] },
    { name: 'diary_entries_combo', properties: ['comboId'] },
  ],
  checks: [
    { name: 'diary_entries_name_check', expression: "name <> ''" },
    { name: 'diary_entries_amount_check', expression: 'amount > 0' },
    { name: 'diary_entries_unit_check', expression: "unit IN ('g', 'ml')" },
    { name: 'diary_entries_kcal_check', expression: 'kcal >= 0' },
  ],
})

/** "I logged everything on this day" (the adaptive TDEE only uses complete days). */
export const DayStatus = defineEntity({
  name: 'DayStatus',
  tableName: 'day_status',
  properties: {
    date: p.type(DayType).primary(),
    complete: p.type(FlagType).default(0),
  },
})

export const diaryTables = ['foods', 'food_barcodes', 'food_portions', 'meal_names', 'diary_entries', 'day_status']

export { isDate } from '../dates.ts'
const now = () => new Date().toISOString()

type EntryRow = InferEntity<typeof DiaryEntry>

/** items per key, each list in the order of items. */
function groupBy<T, K>(items: T[], key: (item: T) => K) {
  const groups = new Map<K, T[]>()
  for (const item of items) {
    const group = groups.get(key(item))
    if (group) group.push(item)
    else groups.set(key(item), [item])
  }
  return groups
}

/** The nutrients of an entry, as stored. */
function nutrientsOf(row: Pick<EntryRow, keyof Nutrients>): Nutrients {
  return Object.fromEntries(nutrientKeys.map((key) => [key, row[key] ?? null])) as Nutrients
}

/** The same as the API sends them. */
const snapshotOf = (row: Pick<EntryRow, keyof Nutrients>) => snapshot(nutrientsOf(row))

/**
 * Total nutrients of the entries per date from..to (both included, oldest first, every date listed). Each date's
 * entries are added up in the order SQLite's GROUP BY read them (index diary_entries_date: meal, sort, id) and as its
 * sum() does (sqliteSum), so the totals are SQLite's to the last bit; nothing known counts as 0.
 */
export async function diaryTotals(em: EntityManager, from: string, to: string): Promise<({ date: string } & Eaten)[]> {
  const rows = await plainRows(
    em,
    DiaryEntry,
    { date: { $gte: from, $lte: to } },
    { fields: ['date', ...nutrientKeys], orderBy: { date: 'asc', meal: 'asc', sort: 'asc', id: 'asc' } },
  )
  const byDate = groupBy(rows, (row) => row.date)
  const days = []
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const entries = byDate.get(date)
    const sums = entries && (Object.fromEntries(nutrientKeys.map((key) => [key, sqliteSum(entries.map((row) => row[key])) ?? 0])) as Nutrients)
    days.push({ date, ...(sums ? (snapshot(sums) as Eaten) : noNutrients) })
  }
  return days
}

/** Dates from..to marked complete. */
export async function completeDates(em: EntityManager, from: string, to: string) {
  const rows = await plainRows(em, DayStatus, { complete: 1, date: { $gte: from, $lte: to } }, { fields: ['date'], orderBy: { date: 'asc' } })
  return rows.map((row) => row.date)
}

/** The portions of the foods ids now, per food (in their order). */
async function portionsOf(em: EntityManager, ids: number[]) {
  const rows = ids.length ? await plainRows(em, FoodPortion, { foodId: { $in: [...new Set(ids)] } }, { fields: ['foodId', 'name', 'amount'], orderBy: { position: 'asc', id: 'asc' } }) : []
  return groupBy(rows, (row) => row.foodId)
}

/** Entries as the API returns them, with the portions of their foods. */
async function toEntries(em: EntityManager, rows: EntryRow[]) {
  const portions = await portionsOf(em, rows.flatMap((row) => (row.foodId ? [row.foodId] : [])))
  return rows.map((row) => ({
    id: row.id,
    date: row.date,
    meal: row.meal as MealKey,
    foodId: row.foodId ?? null,
    quick: row.amount === null || row.amount === undefined,
    name: row.name,
    brand: row.brand ?? null,
    amount: row.amount === null || row.amount === undefined ? null : round(Number(row.amount)),
    unit: row.unit ?? null,
    portionName: row.portionName ?? null,
    portionCount: row.portionCount ?? null,
    nutrients: snapshotOf(row),
    portions: (row.foodId ? (portions.get(row.foodId) ?? []) : []).map(({ name, amount }): Portion => ({ name, amount })), // of the food now, for changing the amount
    createdAt: row.createdAt,
  }))
}

export type DiaryEntry = Awaited<ReturnType<typeof toEntries>>[number]

/** One entry as stored; undefined for an id no entry has (also 'abc' or 1.5 from a request, as SQLite found nothing). */
async function entryRow(em: EntityManager, id: number) {
  const key = rowId(id)
  return key === undefined ? undefined : (await plainRows(em, DiaryEntry, { id: key }))[0]
}

export async function entryById(em: EntityManager, id: number) {
  const row = await entryRow(em, id)
  return row ? (await toEntries(em, [row]))[0] : undefined
}

/** Whether date is marked complete. */
async function isComplete(em: EntityManager, date: string) {
  if (!isDate(date)) return false
  const [status] = await plainRows(em, DayStatus, { date }, { fields: ['complete'] })
  return status?.complete === 1
}

/** The date's meals with their entries and totals, the day's totals and whether it is marked complete. */
export async function diaryDay(em: EntityManager, date: string) {
  const rows = isDate(date) ? await plainRows(em, DiaryEntry, { date }, { orderBy: { sort: 'asc', id: 'asc' } }) : []
  const entries = await toEntries(em, rows)
  const complete = await isComplete(em, date)
  const dayMeals = (await meals(em)).map((meal) => {
    const inMeal = entries.filter((entry) => entry.meal === meal.key)
    return { ...meal, entries: inMeal, totals: totals(inMeal) }
  })
  return { date, complete, meals: dayMeals, totals: totals(entries) }
}

/** The sort of a new entry at the end of the date's meal. */
async function nextSort(em: EntityManager, date: string, meal: string) {
  const [last] = await plainRows(em, DiaryEntry, { date, meal }, { fields: ['sort'], orderBy: { sort: 'desc' }, limit: 1 })
  return (last?.sort ?? 0) + 1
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

/** Adds an entry at the end of its meal; returns its id. The routes and combos log through here. */
export async function insertEntry(em: EntityManager, entry: NewEntry) {
  const { date, meal, foodId, name, brand, amount, unit, portionName, portionCount, nutrients } = entry
  const sort = await nextSort(em, date, meal)
  return em.insert(DiaryEntry, {
    date,
    meal,
    foodId,
    name,
    brand,
    amount,
    unit,
    portionName,
    portionCount,
    ...nutrients,
    kcal: nutrients.kcal!, // every entry has it (quickFrom, foods' own)
    createdAt: now(),
    sort,
    comboId: entry.comboId ?? null,
  })
}

/** Deletes an entry; an id no entry has deletes nothing. */
export async function deleteEntry(em: EntityManager, id: number) {
  const key = rowId(id)
  if (key !== undefined) await em.nativeDelete(DiaryEntry, { id: key })
}

/**
 * Marks date complete (everything logged) or not. Unmarking today (or a later date) only takes the mark back, so the
 * day is still completed once it is over (completePastDays); unmarking an earlier day keeps it incomplete.
 */
export async function setDayComplete(em: EntityManager, date: string, complete: boolean, today = localDate()) {
  if (!complete && date >= today) return void (await em.nativeDelete(DayStatus, { date }))
  await em.upsert(DayStatus, { date, complete: complete ? 1 : 0 })
}

/**
 * Marks the days before today that have diary entries and no mark either way complete; returns those dates. A date
 * marked meanwhile (by a request between the reads and the insert) keeps its mark.
 */
export async function completePastDays(em: EntityManager, today = localDate()) {
  const logged = await plainRows(em, DiaryEntry, { date: { $lt: today } }, { fields: ['date'], distinct: true })
  const marked = new Set((await plainRows(em, DayStatus, { date: { $lt: today } }, { fields: ['date'] })).map((row) => row.date))
  const dates = logged.map((row) => row.date).filter((date) => !marked.has(date)).sort()
  if (dates.length)
    await (em as unknown as import('@mikro-orm/sql').SqlEntityManager)
      .createQueryBuilder(DayStatus)
      .insert(dates.map((date) => ({ date, complete: 1 })))
      .onConflict('date')
      .ignore()
      .execute()
  return dates
}

/**
 * Completes the days that are over now (before it returns) and then once a minute, each time on a fork of its own;
 * returns a function that stops it.
 */
export async function startCompletingPastDays(orm: Orm) {
  let busy = false
  const complete = async () => {
    if (busy) return // a slow run is not started twice
    busy = true
    try {
      await completePastDays(orm.em.fork())
    } catch (error) {
      console.error('completing past days failed:', error)
    } finally {
      busy = false
    }
  }
  await complete()
  const timer = setInterval(() => void complete(), 60_000)
  timer.unref() // never keeps the process alive on its own
  return () => clearInterval(timer)
}

// TEMP(orm-port 1e): sync variants for day-energy.ts and adaptive.ts, removed when they are ported (next commit)
/** As diaryTotals, on node:sqlite. */
export function diaryTotalsSync(db: DatabaseSync, from: string, to: string): ({ date: string } & Eaten)[] {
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
    const nutrients = row && (Object.fromEntries(nutrientKeys.map((key, i) => [key, row[nutrientColumns[i]] as number])) as Nutrients)
    days.push({ date, ...(nutrients ? (snapshot(nutrients) as Eaten) : noNutrients) })
  }
  return days
}

/** As completeDates, on node:sqlite. */
export function completeDatesSync(db: DatabaseSync, from: string, to: string) {
  return db
    .prepare('SELECT date FROM day_status WHERE complete = 1 AND date BETWEEN ? AND ? ORDER BY date')
    .all(from, to)
    .map((row) => String(row.date))
}

// TEMP(orm-port 1e): sync variants for import-ont/import.ts, remove when it is ported
/** As insertEntry, on node:sqlite (inside the import's transaction). */
export function insertEntrySync(db: DatabaseSync, entry: NewEntry) {
  const next = Number(db.prepare('SELECT coalesce(max(sort), 0) + 1 AS next FROM diary_entries WHERE date = ? AND meal = ?').get(entry.date, entry.meal)!.next)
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
      ...nutrientKeys.map((key): SQLInputValue => entry.nutrients[key]),
      now(),
      next,
      entry.comboId ?? null,
    )
  return Number(lastInsertRowid)
}

/** As deleteEntry, on node:sqlite. */
export function deleteEntrySync(db: DatabaseSync, id: number) {
  db.prepare('DELETE FROM diary_entries WHERE id = ?').run(id)
}

/** As setDayComplete, on node:sqlite. */
export function setDayCompleteSync(db: DatabaseSync, date: string, complete: boolean, today = localDate()) {
  if (!complete && date >= today) return void db.prepare('DELETE FROM day_status WHERE date = ?').run(date)
  db.prepare('INSERT INTO day_status (date, complete) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET complete = excluded.complete').run(
    date,
    complete ? 1 : 0,
  )
}
// (end of TEMP(orm-port 1e))

export type DiaryOptions = {
  refFood: (id: string) => Promise<FoodItem | null> // a reference food from foods.db (or live OFF)
}

export function registerDiaryRoutes(app: Express, options: DiaryOptions) {
  registerMealRoutes(app)
  registerFoodListRoutes(app)

  app.get('/api/days/:date/diary', async (req, res) => {
    res.json(await diaryDay(requestEm(), req.params.date))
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
    if (!isMeal(body.meal)) return res.status(400).json({ error: t().diary.chooseMeal })
    const em = requestEm()
    try {
      let entry: NewEntry
      if (body.quick) {
        const { name, nutrients } = quickFrom(body.quick)
        entry = { date, meal: body.meal, foodId: null, name, brand: null, amount: null, unit: null, portionName: null, portionCount: null, nutrients }
      } else {
        let foodId = Number(body.foodId)
        if (typeof body.refId === 'string') {
          const ref = await options.refFood(body.refId)
          if (!ref) return res.status(404).json({ error: t().diary.thisFoodNotFound })
          foodId = await copyOfRef(em, ref)
        }
        const food = await foodById(em, foodId)
        if (!food) return res.status(404).json({ error: t().diary.noSuchFood })
        const amount = amountFrom(body, food.portions)
        const nutrients = scale(food.nutrients, amount.amount / 100)
        entry = { date, meal: body.meal, foodId, name: food.name, brand: food.brand, unit: food.unit, ...amount, nutrients }
      }
      res.status(201).json(await entryById(em, await insertEntry(em, entry)))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  /**
   * Changes an entry: { meal?, amount? | portionName + portionCount? }; a quick add takes { meal?, name?, nutrients? }.
   * A new amount scales the entry's own snapshot, so a food changed since then does not change the entry.
   */
  app.put('/api/diary/:id', async (req, res) => {
    const em = requestEm()
    const body = req.body ?? {}
    const row = await entryRow(em, Number(req.params.id))
    if (!row) return res.status(404).json({ error: t().diary.noSuchEntry })
    if (body.meal !== undefined && !isMeal(body.meal)) return res.status(400).json({ error: t().diary.chooseMeal })
    const [entry] = await toEntries(em, [row])
    const id = row.id
    try {
      // from the stored amount and nutrients, not the rounded ones of entry
      const { name, amount, portionName, portionCount, nutrients } = changedEntry({ ...entry, amount: row.amount ?? null, nutrients: nutrientsOf(row) }, body)
      const meal = body.meal ?? entry.meal
      const sort = meal === entry.meal ? row.sort : await nextSort(em, entry.date, meal)
      await em.nativeUpdate(DiaryEntry, { id }, { meal, name, amount, portionName, portionCount, ...nutrients, kcal: nutrients.kcal!, sort })
      res.json(await entryById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  app.delete('/api/diary/:id', async (req, res) => {
    await deleteEntry(requestEm(), Number(req.params.id))
    res.status(204).end()
  })

  // Copies the entries of { from } (a date) to :date: all of them, or those of { meal } (into { toMeal }, default the same).
  app.post('/api/days/:date/diary/copy', async (req, res) => {
    const { date } = req.params
    const { from, meal, toMeal = meal } = req.body ?? {}
    if (!isDate(date) || !isDate(from)) return res.status(400).json({ error: 'The dates must be YYYY-MM-DD.' })
    if ((meal !== undefined && !isMeal(meal)) || (toMeal !== undefined && !isMeal(toMeal)))
      return res.status(400).json({ error: t().diary.chooseMeal })
    const em = requestEm()
    const rows = await plainRows(em, DiaryEntry, { date: from, ...(meal ? { meal } : {}) }, { orderBy: { meal: 'asc', sort: 'asc', id: 'asc' } })
    // one transaction (before the ORM each entry was written on its own; the answer is the same)
    await em.transactional(async (em) => {
      for (const row of rows) {
        const { foodId = null, name, brand = null, unit = null, portionName = null, portionCount = null } = row
        const amount = row.amount ?? null
        await insertEntry(em, { date, meal: (toMeal ?? row.meal) as MealKey, foodId, name, brand, amount, unit, portionName, portionCount, nutrients: nutrientsOf(row) })
      }
    })
    res.json({ copied: rows.length, day: await diaryDay(em, date) })
  })

  app.get('/api/days/:date/status', async (req, res) => {
    res.json({ date: req.params.date, complete: await isComplete(requestEm(), req.params.date) })
  })

  app.put('/api/days/:date/status', async (req, res) => {
    const { date } = req.params
    if (!isDate(date) || typeof req.body?.complete !== 'boolean') return res.status(400).json({ error: 'Send { complete: true | false }.' })
    await setDayComplete(requestEm(), date, req.body.complete)
    res.json({ date, complete: req.body.complete })
  })

  // Before anything is typed in the add sheet: favourites, and foods logged recently (in ?meal first) up to ?date.
  app.get('/api/diary/suggestions', async (req, res) => {
    const meal = String(req.query.meal ?? '')
    const date = String(req.query.date ?? '')
    if (!isMeal(meal) || !isDate(date)) return res.status(400).json({ error: 'Send ?meal= and ?date=.' })
    res.json(await suggestions(requestEm(), meal, date))
  })

  // One row per entry, for spreadsheets.
  app.get('/api/export-diary.csv', async (_req, res) => {
    const em = requestEm()
    const names = new Map((await meals(em)).map((meal) => [meal.key, meal.name]))
    const rows = await plainRows(em, DiaryEntry, {}, { orderBy: { date: 'asc', meal: 'asc', sort: 'asc', id: 'asc' } })
    const order = [...names.keys()]
    rows.sort((a, b) => String(a.date).localeCompare(String(b.date)) || order.indexOf(a.meal as MealKey) - order.indexOf(b.meal as MealKey))
    const lines = [
      ['date', 'meal', 'food', 'brand', 'amount', 'unit', 'portion', 'portions', 'kcal', 'protein g', 'carbs g', 'sugar g', 'fat g', 'saturated fat g', 'fibre g', 'salt g'],
    ]
    for (const entry of await toEntries(em, rows)) {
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
