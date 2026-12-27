// The diary's routes: a date's diary, logging, changing and deleting entries, copying meals and days, the day's
// status, the add sheet's suggestions and the diary CSV (diary.ts reads and writes them). Registers the meals' and
// your foods' routes first, as it always has.
import type { Express } from 'express'
import { isDate, localDate } from '../../shared/dates.ts'
import type { RefFood } from '../food-data/index.ts'
import { requestEm } from '../platform/request-em.ts'
import { suggestions } from './your-foods.ts'
import { registerFoodListRoutes, sendInputError } from './your-foods.routes.ts'
import { isMeal } from './meals.ts'
import { registerMealRoutes } from './meals.routes.ts'
import { t } from '../../shared/i18n/index.ts'
import { changeEntry, copyEntries, deleteEntry, diaryDay, entryById, entryRow, isComplete, logFood, logQuickAdd, setDayComplete } from './diary.ts'
import { diaryCsv } from './diary-csv.ts'

const dateError = 'The date must be YYYY-MM-DD.'

export function registerDiaryRoutes(app: Express, options: { refFood: RefFood }) {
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
      if (body.quick) return res.status(201).json(await entryById(em, await logQuickAdd(em, date, body.meal, body.quick)))
      const ref = typeof body.refId === 'string' ? await options.refFood(body.refId) : undefined
      if (ref && !ref.item) return res.status(404).json({ error: ref.error ? t().foods.offNotAsked : t().diary.thisFoodNotFound })
      const id = await logFood(em, date, body.meal, body, ref?.item ?? undefined)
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
    try {
      await changeEntry(em, row, body)
      res.json(await entryById(em, row.id))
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
    const copied = await copyEntries(em, from, date, meal, toMeal)
    res.json({ copied, day: await diaryDay(em, date) })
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
    res
      .attachment(`training-diary-${localDate()}.csv`)
      .type('text/csv')
      .send(await diaryCsv(requestEm()))
  })
}
