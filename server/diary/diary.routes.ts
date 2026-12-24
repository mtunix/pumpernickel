// The diary's routes: a date's diary, logging, changing and deleting entries, copying meals and days, the day's
// status, the add sheet's suggestions and the diary CSV (diary.ts reads and writes them). Registers the meals' and
// your foods' routes first, as it always has.
import type { Express } from 'express'
import { csvField } from '../platform/csv.ts'
import { isDate } from '../../shared/dates.ts'
import { nutrientKeys, type FoodItem } from '../../shared/food-data/item.ts'
import { requestEm } from '../platform/request-em.ts'
import { copyOfRef, foodById, suggestions } from './your-foods.ts'
import { registerFoodListRoutes, sendInputError } from './your-foods.routes.ts'
import { isMeal, meals, type MealKey } from './meals.ts'
import { registerMealRoutes } from './meals.routes.ts'
import { amountFrom, changedEntry, quickFrom, scale } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { plainRows } from '../platform/orm-types.ts'
import { DiaryEntry } from './entities.ts'
import { deleteEntry, diaryDay, entryById, entryRow, insertEntry, isComplete, nextSort, nutrientsOf, setDayComplete, toEntries } from './diary.ts'

export type DiaryOptions = {
  refFood: (id: string) => Promise<FoodItem | null> // a reference food from foods.db (or live OFF)
}

const dateError = 'The date must be YYYY-MM-DD.'

export function registerDiaryRoutes(app: Express, options: DiaryOptions) {
  registerMealRoutes(app)
  registerFoodListRoutes(app)

  app.get('/api/days/:date/diary', async (req, res) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: dateError })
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
    if (!isDate(date)) return res.status(400).json({ error: dateError })
    if (!isMeal(body.meal)) return res.status(400).json({ error: t().diary.chooseMeal })
    const em = requestEm()
    try {
      if (body.quick) {
        const { name, nutrients } = quickFrom(body.quick)
        const quick = { foodId: null, name, brand: null, amount: null, unit: null, portionName: null, portionCount: null, nutrients }
        return res.status(201).json(await entryById(em, await insertEntry(em, { date, meal: body.meal, ...quick })))
      }
      const ref = typeof body.refId === 'string' ? await options.refFood(body.refId) : undefined
      if (ref === null) return res.status(404).json({ error: t().diary.thisFoodNotFound })
      // The copy and the entry in one transaction: a refused amount leaves your foods as they were.
      const id = await em.transactional(async (em) => {
        const food = await foodById(em, ref ? await copyOfRef(em, ref) : body.foodId)
        if (!food) return undefined
        const { foodId, name, brand, unit } = food
        const amount = amountFrom(body, food.portions)
        const nutrients = scale(food.nutrients, amount.amount / 100)
        return insertEntry(em, { date, meal: body.meal, foodId, name, brand, unit, ...amount, nutrients })
      })
      if (id === undefined) return res.status(404).json({ error: t().diary.noSuchFood })
      res.status(201).json(await entryById(em, id))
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
    if ((meal !== undefined && !isMeal(meal)) || (toMeal !== undefined && !isMeal(toMeal))) return res.status(400).json({ error: t().diary.chooseMeal })
    const em = requestEm()
    const rows = await plainRows(em, DiaryEntry, { date: from, ...(meal ? { meal } : {}) }, { orderBy: { meal: 'asc', sort: 'asc', id: 'asc' } })
    // one transaction (before the ORM each entry was written on its own; the answer is the same)
    await em.transactional(async (em) => {
      for (const row of rows) {
        const { foodId = null, name, brand = null, unit = null, portionName = null, portionCount = null } = row
        const amount = row.amount ?? null
        await insertEntry(em, {
          date,
          meal: (toMeal ?? row.meal) as MealKey,
          foodId,
          name,
          brand,
          amount,
          unit,
          portionName,
          portionCount,
          nutrients: nutrientsOf(row),
        })
      }
    })
    res.json({ copied: rows.length, day: await diaryDay(em, date) })
  })

  app.get('/api/days/:date/status', async (req, res) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: dateError })
    res.json({ date: req.params.date, complete: await isComplete(requestEm(), req.params.date) })
  })

  app.put('/api/days/:date/status', async (req, res) => {
    const { date } = req.params
    if (!isDate(date)) return res.status(400).json({ error: dateError })
    if (typeof req.body?.complete !== 'boolean') return res.status(400).json({ error: 'Send { complete: true | false }.' })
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
      [
        'date',
        'meal',
        'food',
        'brand',
        'amount',
        'unit',
        'portion',
        'portions',
        'kcal',
        'protein g',
        'carbs g',
        'sugar g',
        'fat g',
        'saturated fat g',
        'fibre g',
        'salt g',
      ],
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
