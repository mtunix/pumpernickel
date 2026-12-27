// /api/combos (list, suggest, read, save, change, delete) and POST /api/days/:date/diary/combo, logging one (combos.ts
// reads them).
import type { Express } from 'express'
import type { RefFood } from '../food-data/index.ts'
import { requestEm } from '../platform/request-em.ts'
import { diaryDay, entryById, insertEntry, isDate, type NewEntry } from './diary.ts'
import { foodById } from './your-foods.ts'
import { sendInputError } from './your-foods.routes.ts'
import { checkItems, refFoodsOf, saveItems } from './items.ts'
import { isMeal } from './meals.ts'
import { checkedAmount, InputError, positive, scale } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { rowId } from '../platform/orm-types.ts'
import { Combo } from './entities.ts'
import { comboById, itemsFromMeal, searchCombos, suggestedCombos } from './combos.ts'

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
      const refs = await refFoodsOf(body.from ? [] : body.items, options.refFood)
      const id = await em.transactional(async (em) => {
        const items = body.from ? await itemsFromMeal(em, body.from) : await checkItems(em, body.items, refs)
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
      const refs = await refFoodsOf(body.items, options.refFood)
      await em.transactional(async (em) => {
        const flag = (value: unknown, old: boolean) => ((value === undefined ? old : value === true) ? 1 : 0)
        await em.nativeUpdate(
          Combo,
          { id },
          { name, favourite: flag(body.favourite, current.favourite), archived: flag(body.archived, current.archived), updatedAt: now() },
        )
        if (body.items !== undefined) await saveItems(em, 'comboItems', id, await checkItems(em, body.items, refs))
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
    const combo = await comboById(em, body.comboId)
    if (!combo) return res.status(404).json({ error: t().diary.noSuchCombo })
    try {
      const items: Record<string, unknown>[] = body.items ?? combo.items
      if (!Array.isArray(items) || !items.length) throw new InputError(t().diary.chooseFood)
      const entries: NewEntry[] = []
      for (const item of items) {
        const food = await foodById(em, item.foodId)
        if (!food) throw new InputError(t().diary.comboFoodNotFound)
        const amount = checkedAmount(item.amount, t().diary.amountOf(food.name))
        const portion = typeof item.portionName === 'string' && item.portionName && positive(item.portionCount)
        entries.push({
          date,
          meal: body.meal,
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
