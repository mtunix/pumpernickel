// Saved combos: several foods with amounts, logged with one tap as one diary entry per food (amounts can be
// changed and items left out while logging): reading, saving, suggesting and logging them. /api/combos and
// POST /api/days/:date/diary/combo are in combos.routes.ts.
// Through the ORM (orm.ts), as your-foods.ts.
import type { EntityManager, FilterQuery, InferEntity } from '@mikro-orm/core'
import { addDays, isDate } from '../../shared/dates.ts'
import type { MealKey } from '../../shared/diary/meals.ts'
import { nutrientKeys, round, type Nutrients } from '../../shared/food-data/item.ts'
import type { RefFood } from '../food-data/index.ts'
import { insertEntry, type NewEntry } from './diary.ts'
import { checkItems, itemsOf, refFoodsOf, saveItems, type Item, type ItemInput } from './items.ts'
import { isMeal } from './meals.ts'
import { foodById } from './your-foods.ts'
import { checkedAmount, findCombos, InputError, positive, scale } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { compareText, plainRows, rowId } from '../platform/orm-types.ts'
import { Combo, DiaryEntry } from './entities.ts'

const now = () => new Date().toISOString()

type ComboRow = InferEntity<typeof Combo>

/**
 * Per combo: how often it was logged (one meal of one date counts once) and when last, from its entries (index
 * diary_entries_combo).
 */
async function usesOf(em: EntityManager, ids: number[]) {
  const entries = ids.length ? await plainRows(em, DiaryEntry, { comboId: { $in: ids } }, { fields: ['comboId', 'date', 'meal'] }) : []
  return new Map(
    ids.map((id) => {
      const own = entries.filter((entry) => entry.comboId === id)
      const lastUsed = own.reduce<string | null>((last, entry) => (last === null || compareText(entry.date, last) > 0 ? entry.date : last), null)
      return [id, { uses: new Set(own.map((entry) => `${entry.date}${entry.meal}`)).size, lastUsed }]
    }),
  )
}

function totalsOf(items: Item[]): Nutrients {
  const total = Object.fromEntries(nutrientKeys.map((key) => [key, null])) as Nutrients
  for (const item of items) for (const key of nutrientKeys) if (item.nutrients[key] !== null) total[key] = round((total[key] ?? 0) + item.nutrients[key]!)
  return total
}

async function toCombo(em: EntityManager, row: ComboRow, use: { uses: number; lastUsed: string | null }) {
  const items = await itemsOf(em, 'comboItems', row.id)
  return {
    id: row.id,
    name: row.name,
    favourite: row.favourite === 1,
    archived: row.archived === 1,
    items,
    totals: totalsOf(items), // of all items; unknown only when no item knows it
    uses: use.uses,
    lastUsed: use.lastUsed,
  }
}

export type Combo = Awaited<ReturnType<typeof toCombo>>

/** The combos that match where, by id (the order SQLite read them in before), as the API returns them. */
async function combosWhere(em: EntityManager, where: FilterQuery<ComboRow>) {
  const rows = await plainRows(em, Combo, where, { orderBy: { id: 'asc' } })
  const uses = await usesOf(
    em,
    rows.map((row) => row.id),
  )
  const combos = []
  for (const row of rows) combos.push(await toCombo(em, row, uses.get(row.id)!))
  return combos
}

/** One combo; undefined for an id no combo has (also 'abc', 1.5 or true from a request: rowId). */
export async function comboById(em: EntityManager, id: unknown) {
  const key = rowId(id)
  return key === undefined ? undefined : (await combosWhere(em, { id: key }))[0]
}

/** Combos whose name (or a food in them) has all query words (shared/diary/rules.ts). */
export async function searchCombos(em: EntityManager, query: string, archived: boolean) {
  return findCombos(await combosWhere(em, { archived: archived ? 1 : 0 }), query)
}

/** The items of the foods logged in one meal of a date (quick adds can't be part of a combo). */
async function itemsFromMeal(em: EntityManager, from: { date?: unknown; meal?: unknown }): Promise<ItemInput[]> {
  if (!isDate(from.date) || !isMeal(from.meal)) throw new InputError('Send from: { date, meal }.')
  const rows = await plainRows(em, DiaryEntry, { date: from.date, meal: from.meal, foodId: { $ne: null } }, { orderBy: { sort: 'asc', id: 'asc' } })
  if (!rows.length) throw new InputError(t().diary.comboNoFoods)
  return rows.map((row) => ({
    foodId: row.foodId!,
    amount: checkedAmount(row.amount, t().diary.amountOf(row.name)),
    portionName: row.portionName ?? null,
    portionCount: row.portionCount ?? null,
  }))
}

/** A combo's name in a body, trimmed. */
function checkedName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name) throw new InputError(t().diary.enterName)
  return name
}

/** Saves a combo (body: POST /api/combos, unchecked); returns its id. Throws an InputError for what it refuses. */
export async function addCombo(em: EntityManager, body: Record<string, unknown>, refFood: RefFood) {
  const name = checkedName(body.name)
  const { from } = body
  const refs = await refFoodsOf(from ? [] : body.items, refFood)
  return em.transactional(async (em) => {
    const items = from ? await itemsFromMeal(em, from) : await checkItems(em, body.items, refs)
    const id = await em.insert(Combo, { name, favourite: body.favourite === true ? 1 : 0, archived: 0, createdAt: now(), updatedAt: now() })
    await saveItems(em, 'comboItems', id, items)
    return id
  })
}

/** Changes the fields of a combo the body has (unchecked; name, favourite, archived, items). Throws an InputError for what it refuses. */
export async function changeCombo(em: EntityManager, current: Combo, body: Record<string, unknown>, refFood: RefFood) {
  const { id } = current
  const name = body.name === undefined ? current.name : checkedName(body.name)
  const flag = (value: unknown, old: boolean) => ((value === undefined ? old : value === true) ? 1 : 0)
  const refs = await refFoodsOf(body.items, refFood)
  await em.transactional(async (em) => {
    await em.nativeUpdate(
      Combo,
      { id },
      { name, favourite: flag(body.favourite, current.favourite), archived: flag(body.archived, current.archived), updatedAt: now() },
    )
    if (body.items !== undefined) await saveItems(em, 'comboItems', id, await checkItems(em, body.items, refs))
  })
}

/** Deletes a combo; an id no combo has deletes nothing. Logged entries keep their snapshot; their combo_id is cleared. */
export async function deleteCombo(em: EntityManager, id: number) {
  const key = rowId(id)
  if (key !== undefined) await em.nativeDelete(Combo, { id: key })
}

/**
 * Logs a combo in a meal of date, one entry per item, marked with the combo; returns the entries' ids. items
 * (unchecked): the combo's own, or as changed in the add sheet. Throws an InputError for what it refuses.
 */
export async function logCombo(em: EntityManager, combo: Combo, date: string, meal: MealKey, items: unknown = combo.items) {
  if (!Array.isArray(items) || !items.length) throw new InputError(t().diary.chooseFood)
  const entries: NewEntry[] = []
  for (const item of items as Record<string, unknown>[]) {
    const food = await foodById(em, item.foodId)
    if (!food) throw new InputError(t().diary.comboFoodNotFound)
    const amount = checkedAmount(item.amount, t().diary.amountOf(food.name))
    const portion = typeof item.portionName === 'string' && item.portionName && positive(item.portionCount)
    entries.push({
      date,
      meal,
      foodId: food.foodId,
      name: food.name,
      brand: food.brand,
      unit: food.unit,
      amount,
      portionName: portion ? String(item.portionName) : null,
      portionCount: portion ? Number(item.portionCount) : null,
      nutrients: scale(food.nutrients, amount / 100),
      comboId: combo.id,
    })
  }
  return em.transactional(async (em) => {
    const ids: number[] = []
    for (const entry of entries) ids.push(await insertEntry(em, entry))
    return ids
  })
}

/**
 * For the add sheet before typing (meal and date checked): favourite combos, then those logged in the 30 days before
 * date (in meal first, then most recent), then new ones (made in the last 30 days, not logged in that window); at most
 * 10, equal ones in the order of their ids.
 */
export async function suggestedCombos(em: EntityManager, meal: string, date: string): Promise<Combo[]> {
  const combos = await plainRows(em, Combo, { archived: 0 }, { orderBy: { id: 'asc' } })
  const window = await plainRows(
    em,
    DiaryEntry,
    { comboId: { $in: combos.map((combo) => combo.id) }, date: { $gte: addDays(date, -30), $lte: date } },
    { fields: ['comboId', 'date', 'meal'] },
  )
  const newSince = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const ranked = combos
    .map((combo) => {
      const entries = window.filter((entry) => entry.comboId === combo.id)
      const latest = entries.reduce<string | null>((last, entry) => (last === null || compareText(entry.date, last) > 0 ? entry.date : last), null)
      return { combo, latest, inMeal: entries.some((entry) => entry.meal === meal) }
    })
    .filter(({ combo, latest }) => combo.favourite === 1 || latest !== null || compareText(combo.createdAt, newSince) >= 0)
  ranked.sort(
    (a, b) =>
      b.combo.favourite - a.combo.favourite ||
      Number(b.inMeal) - Number(a.inMeal) ||
      compareText(b.latest ?? '', a.latest ?? '') || // '': not logged in the window, after every date
      compareText(b.combo.createdAt, a.combo.createdAt),
  )
  const suggested = []
  for (const { combo } of ranked.slice(0, 10)) suggested.push((await comboById(em, combo.id))!)
  return suggested
}
