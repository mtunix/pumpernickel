// Saved combos: several foods with amounts, logged with one tap as one diary entry per food (amounts can be
// changed and items left out while logging). /api/combos and POST /api/days/:date/diary/combo.
// Through the ORM (orm.ts), as your-foods.ts.
import type { Express } from 'express'
import type { EntityManager, FilterQuery, InferEntity } from '@mikro-orm/core'
import { addDays } from '../../shared/dates.ts'
import { nutrientKeys, round, type Nutrients } from '../../shared/food-data/item.ts'
import { requestEm } from '../platform/request-em.ts'
import { DiaryEntry, diaryDay, entryById, insertEntry, isDate, type NewEntry } from './diary.ts'
import { Food, foodById, sendInputError } from './your-foods.ts'
import { checkItems, itemsOf, saveItems, type Item, type ItemInput, type RefFood } from './items.ts'
import { isMeal } from './meals.ts'
import { findCombos, InputError, positive, scale } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { compareText, FlagType, plainRows, RealType, rowId } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

/** A combo: foods logged together in one go (ComboItem). */
export const Combo = defineEntity({
  name: 'Combo',
  tableName: 'combos',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    favourite: p.type(FlagType).default(0),
    archived: p.type(FlagType).default(0), // hidden from the add sheet
    createdAt: p.text(), // ISO timestamp
    updatedAt: p.text(),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [{ name: 'combos_user', properties: ['userId'] }],
  checks: [{ name: 'combos_name_check', expression: "name <> ''" }],
})

/** A food in a combo. A food that is in a combo is archived instead of deleted, so foodId always points to a food. */
export const ComboItem = defineEntity({
  name: 'ComboItem',
  tableName: 'combo_items',
  properties: {
    id: p.integer().primary().autoincrement(),
    comboId: () => p.manyToOne(Combo).mapToPk().fieldName('combo_id').deleteRule('cascade').updateRule('no action'),
    foodId: () => p.manyToOne(Food).mapToPk().fieldName('food_id').deleteRule('no action').updateRule('no action'),
    amount: p.type(RealType), // in the food's unit
    portionName: p.text().nullable(), // entered as portions: amount = portionCount × that portion (just a label)
    portionCount: p.type(RealType).nullable(),
    position: p.integer(),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [
    { name: 'combo_items_combo', properties: ['comboId', 'position'] },
    { name: 'combo_items_food', properties: ['foodId'] },
    { name: 'combo_items_user', properties: ['userId'] },
  ],
  checks: [{ name: 'combo_items_amount_check', expression: 'amount > 0' }],
})

// diary_entries.combo_id (added column, see db.ts) marks entries logged from a combo.
export const comboTables = ['combos', 'combo_items']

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
async function searchCombos(em: EntityManager, query: string, archived: boolean) {
  return findCombos(await combosWhere(em, { archived: archived ? 1 : 0 }), query)
}

/** The items of the foods logged in one meal of a date (quick adds can't be part of a combo). */
async function itemsFromMeal(em: EntityManager, from: { date?: unknown; meal?: unknown }): Promise<ItemInput[]> {
  if (!isDate(from.date) || !isMeal(from.meal)) throw new InputError('Send from: { date, meal }.')
  const rows = await plainRows(em, DiaryEntry, { date: from.date, meal: from.meal, foodId: { $ne: null } }, { orderBy: { sort: 'asc', id: 'asc' } })
  if (!rows.length) throw new InputError(t().diary.comboNoFoods)
  return rows.map((row) => ({
    foodId: row.foodId!,
    amount: Number(row.amount),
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
async function suggestedCombos(em: EntityManager, meal: string, date: string) {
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

const now = () => new Date().toISOString()

export function registerComboRoutes(app: Express, options: { refFood: RefFood }) {
  // ?q= filters by the combo's and its foods' names (folded), ?archived=1 lists the archived ones.
  app.get('/api/combos', async (req, res) => {
    res.json(await searchCombos(requestEm(), String(req.query.q ?? ''), req.query.archived === '1'))
  })

  // For the add sheet before typing: favourite combos, then those logged in the 30 days before ?date (in ?meal
  // first, then most recent), then new ones (made in the last 30 days, not logged in that window).
  app.get('/api/combos/suggestions', async (req, res) => {
    const { meal, date } = req.query
    if (!isMeal(meal) || !isDate(date)) return res.status(400).json({ error: 'Send ?meal= and ?date=.' })
    const em = requestEm()
    const combos = []
    for (const id of await suggestedCombos(em, meal, date)) combos.push(await comboById(em, id))
    res.json(combos)
  })

  app.get('/api/combos/:id', async (req, res) => {
    const combo = await comboById(requestEm(), Number(req.params.id))
    if (combo) res.json(combo)
    else res.status(404).json({ error: t().diary.noSuchCombo })
  })

  /**
   * { name, favourite?, items: [{ foodId | refId, amount | portionName + portionCount }] }, or
   * { name, from: { date, meal } } to save the foods of a logged meal ("Save meal as combo").
   */
  app.post('/api/combos', async (req, res) => {
    const em = requestEm()
    const body = req.body ?? {}
    try {
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!name) throw new InputError(t().diary.enterName)
      const items = body.from ? await itemsFromMeal(em, body.from) : await checkItems(em, body.items, options.refFood)
      const id = await em.transactional(async (em) => {
        const id = await em.insert(Combo, { name, favourite: body.favourite === true ? 1 : 0, archived: 0, createdAt: now(), updatedAt: now() })
        await saveItems(em, 'comboItems', id, items)
        return id
      })
      res.status(201).json(await comboById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Takes the whole combo or only the fields to change ({ favourite }, { archived }, { items }).
  app.put('/api/combos/:id', async (req, res) => {
    const em = requestEm()
    const body = req.body ?? {}
    const current = await comboById(em, Number(req.params.id))
    if (!current) return res.status(404).json({ error: t().diary.noSuchCombo })
    const id = current.id
    try {
      const name = body.name === undefined ? current.name : typeof body.name === 'string' ? body.name.trim() : ''
      if (!name) throw new InputError(t().diary.enterName)
      const items = body.items === undefined ? undefined : await checkItems(em, body.items, options.refFood)
      await em.transactional(async (em) => {
        const flag = (value: unknown, old: boolean) => ((value === undefined ? old : value === true) ? 1 : 0)
        await em.nativeUpdate(
          Combo,
          { id },
          { name, favourite: flag(body.favourite, current.favourite), archived: flag(body.archived, current.archived), updatedAt: now() },
        )
        if (items) await saveItems(em, 'comboItems', id, items)
      })
      res.json(await comboById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Logged entries keep their snapshot; their combo_id is cleared.
  app.delete('/api/combos/:id', async (req, res) => {
    const id = rowId(Number(req.params.id))
    if (id !== undefined) await requestEm().nativeDelete(Combo, { id })
    res.status(204).end()
  })

  /**
   * Logs a combo: { comboId, meal, items? }. items (default: the combo's) are [{ foodId, amount, portionName?,
   * portionCount? }] as changed in the add sheet, without the ones left out. One entry per item, marked with the combo.
   */
  app.post('/api/days/:date/diary/combo', async (req, res) => {
    const { date } = req.params
    const body = req.body ?? {}
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    if (!isMeal(body.meal)) return res.status(400).json({ error: t().diary.chooseMeal })
    const em = requestEm()
    const combo = await comboById(em, Number(body.comboId))
    if (!combo) return res.status(404).json({ error: t().diary.noSuchCombo })
    try {
      const items: Record<string, unknown>[] = body.items ?? combo.items
      if (!Array.isArray(items) || !items.length) throw new InputError(t().diary.chooseFood)
      const entries: NewEntry[] = []
      for (const item of items) {
        const food = await foodById(em, Number(item.foodId))
        if (!food) throw new InputError(t().diary.comboFoodNotFound)
        if (!positive(item.amount)) throw new InputError(t().diary.amountOf(food.name))
        const portion = typeof item.portionName === 'string' && item.portionName && positive(item.portionCount)
        entries.push({
          date,
          meal: body.meal,
          foodId: food.foodId,
          name: food.name,
          brand: food.brand,
          unit: food.unit,
          amount: item.amount,
          portionName: portion ? String(item.portionName) : null,
          portionCount: portion ? Number(item.portionCount) : null,
          nutrients: scale(food.nutrients, item.amount / 100),
          comboId: combo.id,
        })
      }
      const ids = await em.transactional(async (em) => {
        const ids = []
        for (const entry of entries) ids.push(await insertEntry(em, entry))
        return ids
      })
      const logged = []
      for (const id of ids) logged.push(await entryById(em, id))
      res.status(201).json({ entries: logged, day: await diaryDay(em, date) })
    } catch (error) {
      sendInputError(res, error)
    }
  })
}
