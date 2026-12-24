// Saved combos: several foods with amounts, logged with one tap as one diary entry per food (amounts can be
// changed and items left out while logging). /api/combos and POST /api/days/:date/diary/combo are in
// combos.routes.ts.
// Through the ORM (orm.ts), as your-foods.ts.
import type { EntityManager, FilterQuery, InferEntity } from '@mikro-orm/core'
import { addDays } from '../../shared/dates.ts'
import { nutrientKeys, round, type Nutrients } from '../../shared/food-data/item.ts'
import { isDate } from './diary.ts'
import { itemsOf, type Item, type ItemInput } from './items.ts'
import { isMeal } from './meals.ts'
import { checkedAmount, findCombos, InputError } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { compareText, plainRows, rowId } from '../platform/orm-types.ts'
import { Combo, DiaryEntry } from './entities.ts'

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

/** One combo; undefined for an id no combo has (also 'abc' or 1.5 from a request, as SQLite found nothing). */
export async function comboById(em: EntityManager, id: number) {
  const key = rowId(id)
  return key === undefined ? undefined : (await combosWhere(em, { id: key }))[0]
}

/** Combos whose name (or a food in them) has all query words (shared/diary/rules.ts). */
export async function searchCombos(em: EntityManager, query: string, archived: boolean) {
  return findCombos(await combosWhere(em, { archived: archived ? 1 : 0 }), query)
}

/** The items of the foods logged in one meal of a date (quick adds can't be part of a combo). */
export async function itemsFromMeal(em: EntityManager, from: { date?: unknown; meal?: unknown }): Promise<ItemInput[]> {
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

/**
 * For the add sheet before typing (meal and date checked): favourite combos, then those logged in the 30 days before
 * date (in meal first, then most recent), then new ones (made in the last 30 days, not logged in that window); at most
 * 10. Worked out as SQLite's query did: per combo the entries in the window (count, those in meal, the latest date),
 * NULL (no entries) last when descending, equal ones in the order of their ids.
 */
export async function suggestedCombos(em: EntityManager, meal: string, date: string) {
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
      // sum(e.meal = ?) of no entries is NULL, lower than any number
      return { combo, count: entries.length, inMeal: entries.length ? entries.filter((entry) => entry.meal === meal).length : null, latest }
    })
    .filter(({ combo, count }) => combo.favourite === 1 || count > 0 || compareText(combo.createdAt, newSince) >= 0)
  const descending = <T>(a: T | null, b: T | null, compare: (x: T, y: T) => number) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : compare(b, a))
  ranked.sort(
    (a, b) =>
      b.combo.favourite - a.combo.favourite ||
      Number(b.count > 0) - Number(a.count > 0) ||
      descending(a.inMeal, b.inMeal, (x, y) => x - y) ||
      descending(a.latest, b.latest, compareText) ||
      compareText(b.combo.createdAt, a.combo.createdAt),
  )
  return ranked.slice(0, 10).map(({ combo }) => combo.id)
}
