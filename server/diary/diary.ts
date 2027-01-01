// The food diary: a day's entries per meal, logging, changing and copying them, the totals per date, day complete. The
// routes are in diary.routes.ts, the CSV in diary-csv.ts, the tables in entities.ts.
//
// Through the ORM (orm.ts), as your-foods.ts: rows are written with insert, nativeUpdate and nativeDelete and read as
// plain rows, or with find where a read came here from another feature as it was (mealsLoggedOn, loggedOrComplete). A
// date in a request that is no date (YYYY-MM-DD) finds no entries and no mark without asking the database: SQLite found
// none for it either (every stored date is one), and Postgres would refuse it for its date column.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { addDays, isDate, localDate } from '../../shared/dates.ts'
import { mealKeys, type MealKey } from '../../shared/diary/meals.ts'
import { nutrientKeys, nutrientsOf, round, type FoodItem, type Nutrients, type Portion } from '../../shared/food-data/item.ts'
import type { Orm } from '../platform/orm.ts'
import { userEm } from '../platform/owner.ts'
import { activeUsers } from '../platform/users.ts'
import { meals } from './meals.ts'
import { copyOfRef, foodById } from './your-foods.ts'
import { amountFrom, changedEntry, noNutrients, quickFrom, scale, snapshot, totals, type Eaten } from '../../shared/diary/rules.ts'
import { batches, compareText, groupBy, plainRows, rowId, sqliteSum } from '../platform/orm-types.ts'
import { DayStatus, DiaryEntry, FoodPortion } from './entities.ts'

const now = () => new Date().toISOString()

type EntryRow = InferEntity<typeof DiaryEntry>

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

/** Whether any diary entry is stored. */
export async function hasEntries(em: EntityManager) {
  return (await em.find(DiaryEntry, {}, { limit: 1 })).length > 0
}

/** Dates from..to with diary entries, each once. */
export async function loggedDates(em: EntityManager, from: string, to: string) {
  return (await plainRows(em, DiaryEntry, { date: { $gte: from, $lte: to } }, { fields: ['date'], distinct: true })).map((row) => row.date)
}

/** The first date with diary entries or marked complete; the estimate's window never starts before it. */
export async function firstLoggedDate(em: EntityManager) {
  const [entry] = await plainRows(em, DiaryEntry, {}, { fields: ['date'], orderBy: { date: 'asc' }, limit: 1 })
  const [complete] = await plainRows(em, DayStatus, { complete: 1 }, { fields: ['date'], orderBy: { date: 'asc' }, limit: 1 })
  const dates = [entry?.date, complete?.date].filter((date) => date !== undefined)
  return dates.sort(compareText)[0] ?? null
}

/**
 * When each meal was first logged on date: the created_at of its first entry made on that local date (one logged
 * ahead the day before doesn't count).
 */
export async function mealsLoggedOn(em: EntityManager, date: string) {
  const logged = new Map<string, string>()
  for (const entry of await em.find(DiaryEntry, { date }, { orderBy: { createdAt: 'asc' } }))
    if (!logged.has(entry.meal) && localDate(new Date(entry.createdAt)) === date) logged.set(entry.meal, entry.createdAt)
  return logged
}

/** The portions of the foods ids now, per food (in their order). */
async function portionsOf(em: EntityManager, ids: number[]) {
  const rows = ids.length
    ? await plainRows(
        em,
        FoodPortion,
        { foodId: { $in: [...new Set(ids)] } },
        { fields: ['foodId', 'name', 'amount'], orderBy: { position: 'asc', id: 'asc' } },
      )
    : []
  return groupBy(rows, (row) => row.foodId)
}

/** Entries as the API returns them, with the portions of their foods. */
export async function toEntries(em: EntityManager, rows: EntryRow[]) {
  const portions = await portionsOf(
    em,
    rows.flatMap((row) => (row.foodId ? [row.foodId] : [])),
  )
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
    nutrients: snapshot(nutrientsOf(row)),
    portions: (row.foodId ? (portions.get(row.foodId) ?? []) : []).map(({ name, amount }): Portion => ({ name, amount })), // of the food now, for changing the amount
    createdAt: row.createdAt,
  }))
}

export type DiaryEntry = Awaited<ReturnType<typeof toEntries>>[number]

/** One entry as stored; undefined for an id no entry has (also 'abc' or 1.5 from a request, as SQLite found nothing). */
export async function entryRow(em: EntityManager, id: number) {
  const key = rowId(id)
  return key === undefined ? undefined : (await plainRows(em, DiaryEntry, { id: key }))[0]
}

export async function entryById(em: EntityManager, id: number) {
  const row = await entryRow(em, id)
  return row ? (await toEntries(em, [row]))[0] : undefined
}

/** Whether date has diary entries or is marked complete (the reminder of nothing logged is due on neither). */
export async function loggedOrComplete(em: EntityManager, date: string) {
  const logged = (await em.find(DiaryEntry, { date }, { limit: 1 })).length > 0
  const complete = (await em.findOne(DayStatus, { date }))?.complete === 1
  return logged || complete
}

/** Every entry's id and date, and when it was made. */
export const entryIdsAndDates = (em: EntityManager) => plainRows(em, DiaryEntry, {}, { fields: ['id', 'date', 'createdAt'] })

/** Whether date is marked complete. */
export async function isComplete(em: EntityManager, date: string) {
  if (!isDate(date)) return false
  const [status] = await plainRows(em, DayStatus, { date }, { fields: ['complete'] })
  return status?.complete === 1
}

/** The date's meals with their entries and totals, the day's totals, whether it is marked complete, and the meals the day before has entries in. */
export async function diaryDay(em: EntityManager, date: string) {
  const rows = isDate(date) ? await plainRows(em, DiaryEntry, { date }, { orderBy: { sort: 'asc', id: 'asc' } }) : []
  const entries = await toEntries(em, rows)
  const complete = await isComplete(em, date)
  const dayMeals = (await meals(em)).map((meal) => {
    const inMeal = entries.filter((entry) => entry.meal === meal.key)
    return { ...meal, entries: inMeal, totals: totals(inMeal) }
  })
  const before = isDate(date) ? await plainRows(em, DiaryEntry, { date: addDays(date, -1) }, { fields: ['meal'] }) : []
  const copyable = mealKeys.filter((key) => before.some(({ meal }) => meal === key))
  return { date, complete, meals: dayMeals, totals: totals(entries), copyable }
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

/** Adds an entry at the end of its meal; returns its id. */
export async function insertEntry(em: EntityManager, entry: NewEntry) {
  return em.insert(DiaryEntry, newRow(entry, await nextSort(em, entry.date, entry.meal), now()))
}

/** Adds many entries, each at the end of its meal in the order given, a statement per batch; returns their ids in that order. */
export async function insertEntries(em: EntityManager, entries: NewEntry[], createdAt = now()) {
  const place = (entry: { date: string; meal: string }) => `${entry.date} ${entry.meal}`
  const last = new Map<string, number>()
  for (const row of await plainRows(em, DiaryEntry, {}, { fields: ['date', 'meal', 'sort'] }))
    last.set(place(row), Math.max(last.get(place(row)) ?? 0, row.sort))
  const rows = entries.map((entry) => {
    const sort = (last.get(place(entry)) ?? 0) + 1
    last.set(place(entry), sort)
    return newRow(entry, sort, createdAt)
  })
  const ids: number[] = []
  for (const batch of batches(rows)) ids.push(...(await em.insertMany(DiaryEntry, batch)))
  return ids
}

/** An entry as it is stored, at sort in its meal. */
function newRow(entry: NewEntry, sort: number, createdAt: string) {
  const { date, meal, foodId, name, brand, amount, unit, portionName, portionCount, nutrients } = entry
  return {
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
    createdAt,
    sort,
    comboId: entry.comboId ?? null,
  }
}

/**
 * Logs a food in a meal of date (body: foodId, or the reference food ref; amount | portionName + portionCount,
 * unchecked); returns the entry's id, undefined when there is no such food. The copy of a reference food and the entry
 * are one transaction: a refused amount (an InputError) leaves your foods as they were.
 */
export async function logFood(em: EntityManager, date: string, meal: MealKey, body: Record<string, unknown>, ref?: FoodItem) {
  return em.transactional(async (em) => {
    const food = await foodById(em, ref ? await copyOfRef(em, ref) : body.foodId)
    if (!food) return undefined
    const { foodId, name, brand, unit } = food
    const amount = amountFrom(body, food.portions)
    const nutrients = scale(food.nutrients, amount.amount / 100)
    return insertEntry(em, { date, meal, foodId, name, brand, unit, ...amount, nutrients })
  })
}

/** Logs a quick add (body: name and nutrients, unchecked; an InputError for what it refuses); returns the entry's id. */
export async function logQuickAdd(em: EntityManager, date: string, meal: MealKey, body: Record<string, unknown>) {
  const { name, nutrients } = quickFrom(body)
  return insertEntry(em, { date, meal, foodId: null, name, brand: null, amount: null, unit: null, portionName: null, portionCount: null, nutrients })
}

/**
 * Changes an entry (body: PUT /api/diary/:id, its meal checked): what changedEntry works out from the stored amount and
 * nutrients, not from the rounded ones of the API. In another meal it goes to the end. Throws an InputError for what it
 * refuses.
 */
export async function changeEntry(em: EntityManager, row: EntryRow, body: Record<string, unknown> & { meal?: MealKey }) {
  const [entry] = await toEntries(em, [row])
  const { name, amount, portionName, portionCount, nutrients } = changedEntry({ ...entry, amount: row.amount ?? null, nutrients: nutrientsOf(row) }, body)
  const meal = body.meal ?? entry.meal
  const sort = meal === entry.meal ? row.sort : await nextSort(em, entry.date, meal)
  await em.nativeUpdate(DiaryEntry, { id: row.id }, { meal, name, amount, portionName, portionCount, ...nutrients, kcal: nutrients.kcal!, sort })
}

/** Copies the entries of a date with their snapshots to another: all of them, or those of meal (into toMeal). Returns how many. */
export async function copyEntries(em: EntityManager, from: string, to: string, meal?: MealKey, toMeal = meal) {
  const rows = await plainRows(em, DiaryEntry, { date: from, ...(meal ? { meal } : {}) }, { orderBy: { meal: 'asc', sort: 'asc', id: 'asc' } })
  await em.transactional(async (em) => {
    for (const row of rows) {
      const { foodId = null, name, brand = null, amount = null, unit = null, portionName = null, portionCount = null } = row
      const entry = { foodId, name, brand, amount, unit, portionName, portionCount, nutrients: nutrientsOf(row) }
      await insertEntry(em, { date: to, meal: toMeal ?? (row.meal as MealKey), ...entry })
    }
  })
  return rows.length
}

/** Deletes an entry; an id no entry has deletes nothing. */
export async function deleteEntry(em: EntityManager, id: number) {
  const key = rowId(id)
  if (key !== undefined) await em.nativeDelete(DiaryEntry, { id: key })
}

/** Deletes many entries, a statement per batch. */
export async function deleteEntries(em: EntityManager, ids: number[]) {
  for (const batch of batches(ids)) await em.nativeDelete(DiaryEntry, { id: { $in: batch } })
}

/**
 * Marks date complete (everything logged) or not. Unmarking today (or a later date) only takes the mark back, so the
 * day is still completed once it is over (completePastDays); unmarking an earlier day keeps it incomplete.
 */
export async function setDayComplete(em: EntityManager, date: string, complete: boolean, today = localDate()) {
  await setDaysComplete(em, [date], complete, today)
}

/** The same for many dates, a statement per batch. */
export async function setDaysComplete(em: EntityManager, dates: string[], complete: boolean, today = localDate()) {
  const unmarked = complete ? [] : dates.filter((date) => date >= today)
  if (unmarked.length) await em.nativeDelete(DayStatus, { date: { $in: unmarked } })
  const marked = dates.filter((date) => complete || date < today)
  for (const batch of batches(marked))
    await em.upsertMany(
      DayStatus,
      batch.map((date) => ({ date, complete: complete ? 1 : 0 })),
    )
}

/** Marks those of the dates that are over and have no mark incomplete, so they aren't completed for being over (completePastDays). */
export async function keepIncomplete(em: EntityManager, dates: string[], today = localDate()) {
  for (const batch of batches(dates.filter((date) => date < today)))
    await em.upsertMany(
      DayStatus,
      batch.map((date) => ({ date, complete: 0 })),
      { onConflictAction: 'ignore' },
    )
}

/**
 * Marks the days before today that have diary entries and no mark either way complete; returns those dates. A date
 * marked meanwhile (by a request between the reads and the insert) keeps its mark.
 */
export async function completePastDays(em: EntityManager, today = localDate()) {
  const logged = await plainRows(em, DiaryEntry, { date: { $lt: today } }, { fields: ['date'], distinct: true })
  const marked = new Set((await plainRows(em, DayStatus, { date: { $lt: today } }, { fields: ['date'] })).map((row) => row.date))
  const dates = logged
    .map((row) => row.date)
    .filter((date) => !marked.has(date))
    .sort()
  if (dates.length) {
    const insert = (em as unknown as import('@mikro-orm/sql').SqlEntityManager)
      .createQueryBuilder(DayStatus)
      .insert(dates.map((date) => ({ date, complete: 1 })))
      .onConflict(['userId', 'date'])
      .ignore()
    await insert.applyFilters() // (an insert has no condition: its rows get the person's user_id)
    await insert.execute()
  }
  return dates
}

/**
 * Completes the days that are over now (before it returns) and then once a minute: for every person (not disabled),
 * each time on an EntityManager of their own; returns a function that stops it.
 */
export async function startCompletingPastDays(orm: Orm) {
  let busy = false
  const complete = async () => {
    if (busy) return // a slow run is not started twice
    busy = true
    try {
      for (const user of await activeUsers(orm.em.fork())) {
        try {
          await completePastDays(userEm(orm, user.id))
        } catch (error) {
          console.error(`completing past days failed for ${user.username}:`, error)
        }
      }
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
