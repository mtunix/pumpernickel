// /api/your-foods: list, create, change, archive and delete your foods (your-foods.ts reads and writes them). Also
// sendInputError, with which every route of the diary answers an input it refuses.
import type { Express, Response } from 'express'
import { requestEm } from '../platform/request-em.ts'
import { InputError } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { changeFood, checkFood, createFood, foodById, removeFood, searchYourFoods } from './your-foods.ts'

export function sendInputError(res: Response, error: unknown) {
  if (!(error instanceof InputError)) throw error
  res.status(400).json({ error: error.message })
}

export function registerFoodListRoutes(app: Express) {
  // ?q= filters (folded like the food search), ?archived=1 lists the archived ones instead.
  app.get('/api/your-foods', async (req, res) => {
    res.json(await searchYourFoods(requestEm(), String(req.query.q ?? ''), { archived: req.query.archived === '1' }))
  })

  app.get('/api/your-foods/:id', async (req, res) => {
    const food = await foodById(requestEm(), Number(req.params.id))
    if (food) res.json(food)
    else res.status(404).json({ error: t().diary.noSuchFood })
  })

  app.post('/api/your-foods', async (req, res) => {
    const em = requestEm()
    try {
      const id = await createFood(em, checkFood(req.body))
      res.status(201).json(await foodById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Takes the whole food or just the fields to change (e.g. { favourite: true } or { archived: false }).
  app.put('/api/your-foods/:id', async (req, res) => {
    const em = requestEm()
    const current = await foodById(em, Number(req.params.id))
    if (!current) return res.status(404).json({ error: t().diary.noSuchFood })
    try {
      await changeFood(em, current, req.body)
      res.json(await foodById(em, current.foodId))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // One that is used is archived instead: { archived: true }.
  app.delete('/api/your-foods/:id', async (req, res) => {
    const removed = await removeFood(requestEm(), Number(req.params.id))
    if (removed === 'archived') res.json({ archived: true })
    else res.status(204).end()
  })
}
