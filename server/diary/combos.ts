// Saved combos: several foods with amounts, logged with one tap as one diary entry per food (amounts can be
// changed and items left out while logging). /api/combos and POST /api/days/:date/diary/combo.
import type { Express } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { nutrientKeys, round, type Nutrients } from '../foods/item.ts'
import { diaryDay, entryById, insertEntry, isDate } from './diary.ts'
import { inTransaction } from '../transaction.ts'
import { Food, foodById, sendInputError } from './foods.ts'
import { checkItems, itemsOf, saveItems, type Item, type ItemInput, type RefFood } from './items.ts'
import { isMeal } from './meals.ts'
import { findCombos, InputError, positive, scale } from './rules.ts'
import { t } from '../i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { FlagType, RealType } from '../orm-types.ts'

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
  },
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
  },
  indexes: [
    { name: 'combo_items_combo', properties: ['comboId', 'position'] },
    { name: 'combo_items_food', properties: ['foodId'] },
  ],
  checks: [{ name: 'combo_items_amount_check', expression: 'amount > 0' }],
})

// diary_entries.combo_id (added column, see db.ts) marks entries logged from a combo.
export const comboTables = ['combos', 'combo_items']

const itemTable = { table: 'combo_items', owner: 'combo_id' } as const

// Per combo: how often it was logged (one meal of one date counts once) and when last (index diary_entries_combo).
export const comboQuery = `
  SELECT c.*, (SELECT count(DISTINCT date || meal) FROM diary_entries WHERE combo_id = c.id) AS uses,
         (SELECT max(date) FROM diary_entries WHERE combo_id = c.id) AS last_used
  FROM combos c`

function totalsOf(items: Item[]): Nutrients {
  const total = Object.fromEntries(nutrientKeys.map((key) => [key, null])) as Nutrients
  for (const item of items) for (const key of nutrientKeys) if (item.nutrients[key] !== null) total[key] = round((total[key] ?? 0) + item.nutrients[key]!)
  return total
}

function toCombo(db: DatabaseSync, row: Record<string, SQLInputValue>) {
  const items = itemsOf(db, itemTable, Number(row.id))
  return {
    id: Number(row.id),
    name: String(row.name),
    favourite: row.favourite === 1,
    archived: row.archived === 1,
    items,
    totals: totalsOf(items), // of all items; unknown only when no item knows it
    uses: Number(row.uses),
    lastUsed: (row.last_used as string | null) ?? null,
  }
}

export type Combo = ReturnType<typeof toCombo>

export function comboById(db: DatabaseSync, id: number) {
  const row = db.prepare(`${comboQuery} WHERE c.id = ?`).get(id)
  return row ? toCombo(db, row) : undefined
}

/** Combos whose name (or a food in them) has all query words (rules.ts). */
function searchCombos(db: DatabaseSync, query: string, archived: boolean) {
  const rows = db.prepare(`${comboQuery} WHERE c.archived = ?`).all(archived ? 1 : 0)
  return findCombos(rows.map((row) => toCombo(db, row)), query)
}

/** The items of the foods logged in one meal of a date (quick adds can't be part of a combo). */
function itemsFromMeal(db: DatabaseSync, from: { date?: unknown; meal?: unknown }): ItemInput[] {
  if (!isDate(from.date) || !isMeal(from.meal)) throw new InputError('Send from: { date, meal }.')
  const rows = db.prepare('SELECT * FROM diary_entries WHERE date = ? AND meal = ? AND food_id IS NOT NULL ORDER BY sort, id').all(String(from.date), from.meal)
  if (!rows.length) throw new InputError(t().diary.comboNoFoods)
  return rows.map((row) => ({
    foodId: Number(row.food_id),
    amount: Number(row.amount),
    portionName: (row.portion_name as string | null) ?? null,
    portionCount: (row.portion_count as number | null) ?? null,
  }))
}

const now = () => new Date().toISOString()

export function registerComboRoutes(app: Express, db: DatabaseSync, options: { refFood: RefFood }) {
  // ?q= filters by the combo's and its foods' names (folded), ?archived=1 lists the archived ones.
  app.get('/api/combos', (req, res) => {
    res.json(searchCombos(db, String(req.query.q ?? ''), req.query.archived === '1'))
  })

  // For the add sheet before typing: favourite combos, then those logged in the 30 days before ?date (in ?meal
  // first, then most recent), then new ones (made in the last 30 days, not logged in that window).
  app.get('/api/combos/suggestions', (req, res) => {
    const { meal, date } = req.query
    if (!isMeal(meal) || !isDate(date)) return res.status(400).json({ error: 'Send ?meal= and ?date=.' })
    const rows = db
      .prepare(
        `SELECT c.id FROM combos c LEFT JOIN diary_entries e ON e.combo_id = c.id AND e.date BETWEEN date(?1, '-30 days') AND ?1
         WHERE c.archived = 0 GROUP BY c.id
         HAVING c.favourite = 1 OR count(e.id) > 0 OR c.created_at >= ?3
         ORDER BY c.favourite DESC, count(e.id) > 0 DESC, sum(e.meal = ?2) DESC, max(e.date) DESC, c.created_at DESC LIMIT 10`,
      )
      .all(String(date), meal, new Date(Date.now() - 30 * 86_400_000).toISOString())
    res.json(rows.map((row) => comboById(db, Number(row.id))))
  })

  app.get('/api/combos/:id', (req, res) => {
    const combo = comboById(db, Number(req.params.id))
    if (combo) res.json(combo)
    else res.status(404).json({ error: t().diary.noSuchCombo })
  })

  /**
   * { name, favourite?, items: [{ foodId | refId, amount | portionName + portionCount }] }, or
   * { name, from: { date, meal } } to save the foods of a logged meal ("Save meal as combo").
   */
  app.post('/api/combos', async (req, res) => {
    const body = req.body ?? {}
    try {
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!name) throw new InputError(t().diary.enterName)
      const items = body.from ? itemsFromMeal(db, body.from) : await checkItems(db, body.items, options.refFood)
      const id = inTransaction(db, () => {
        const { lastInsertRowid } = db
          .prepare('INSERT INTO combos (name, favourite, archived, created_at, updated_at) VALUES (?, ?, 0, ?, ?)')
          .run(name, body.favourite === true ? 1 : 0, now(), now())
        saveItems(db, itemTable, Number(lastInsertRowid), items)
        return Number(lastInsertRowid)
      })
      res.status(201).json(comboById(db, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Takes the whole combo or only the fields to change ({ favourite }, { archived }, { items }).
  app.put('/api/combos/:id', async (req, res) => {
    const id = Number(req.params.id)
    const body = req.body ?? {}
    const current = comboById(db, id)
    if (!current) return res.status(404).json({ error: t().diary.noSuchCombo })
    try {
      const name = body.name === undefined ? current.name : typeof body.name === 'string' ? body.name.trim() : ''
      if (!name) throw new InputError(t().diary.enterName)
      const items = body.items === undefined ? undefined : await checkItems(db, body.items, options.refFood)
      inTransaction(db, () => {
        const flag = (value: unknown, old: boolean) => ((value === undefined ? old : value === true) ? 1 : 0)
        db.prepare('UPDATE combos SET name = ?, favourite = ?, archived = ?, updated_at = ? WHERE id = ?').run(
          name,
          flag(body.favourite, current.favourite),
          flag(body.archived, current.archived),
          now(),
          id,
        )
        if (items) saveItems(db, itemTable, id, items)
      })
      res.json(comboById(db, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Logged entries keep their snapshot; their combo_id is cleared.
  app.delete('/api/combos/:id', (req, res) => {
    db.prepare('DELETE FROM combos WHERE id = ?').run(Number(req.params.id))
    res.status(204).end()
  })

  /**
   * Logs a combo: { comboId, meal, items? }. items (default: the combo's) are [{ foodId, amount, portionName?,
   * portionCount? }] as changed in the add sheet, without the ones left out. One entry per item, marked with the combo.
   */
  app.post('/api/days/:date/diary/combo', (req, res) => {
    const { date } = req.params
    const body = req.body ?? {}
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    if (!isMeal(body.meal)) return res.status(400).json({ error: t().diary.chooseMeal })
    const combo = comboById(db, Number(body.comboId))
    if (!combo) return res.status(404).json({ error: t().diary.noSuchCombo })
    try {
      const items: Record<string, unknown>[] = body.items ?? combo.items
      if (!Array.isArray(items) || !items.length) throw new InputError(t().diary.chooseFood)
      const entries = items.map((item) => {
        const food = foodById(db, Number(item.foodId))
        if (!food) throw new InputError(t().diary.comboFoodNotFound)
        if (!positive(item.amount)) throw new InputError(t().diary.amountOf(food.name))
        const portion = typeof item.portionName === 'string' && item.portionName && positive(item.portionCount)
        return {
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
        }
      })
      const ids = inTransaction(db, () => entries.map((entry) => insertEntry(db, entry)))
      res.status(201).json({ entries: ids.map((id) => entryById(db, id)), day: diaryDay(db, date) })
    } catch (error) {
      sendInputError(res, error)
    }
  })
}
