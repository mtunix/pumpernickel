// /api/combos (list, suggest, read, save, change, delete) and POST /api/days/:date/diary/combo, logging one (combos.ts
// reads and writes them).
import type { Express } from 'express'
import type { RefFood } from '../food-data/index.ts'
import { requestEm } from '../platform/request-em.ts'
import { isDate } from '../../shared/dates.ts'
import { diaryDay, entryById } from './diary.ts'
import { sendInputError } from './your-foods.routes.ts'
import { isMeal } from './meals.ts'
import { t } from '../../shared/i18n/index.ts'
import { addCombo, changeCombo, comboById, deleteCombo, logCombo, searchCombos, suggestedCombos } from './combos.ts'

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
    res.json(await suggestedCombos(requestEm(), meal, date))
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
    try {
      const id = await addCombo(em, req.body ?? {}, options.refFood)
      res.status(201).json(await comboById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Takes the whole combo or only the fields to change ({ favourite }, { archived }, { items }).
  app.put('/api/combos/:id', async (req, res) => {
    const em = requestEm()
    const current = await comboById(em, Number(req.params.id))
    if (!current) return res.status(404).json({ error: t().diary.noSuchCombo })
    try {
      await changeCombo(em, current, req.body ?? {}, options.refFood)
      res.json(await comboById(em, current.id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  app.delete('/api/combos/:id', async (req, res) => {
    await deleteCombo(requestEm(), Number(req.params.id))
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
      const logged = []
      for (const id of await logCombo(em, combo, date, body.meal, body.items ?? undefined)) logged.push(await entryById(em, id))
      res.status(201).json({ entries: logged, day: await diaryDay(em, date) })
    } catch (error) {
      sendInputError(res, error)
    }
  })
}
