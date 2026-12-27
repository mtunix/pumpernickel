// GET/PUT /api/meals: the meals with their names, and renaming them (meals.ts reads them).
import type { Express } from 'express'
import { requestEm } from '../platform/request-em.ts'
import { MealName } from './entities.ts'
import { defaultNames, isMeal, meals, type MealKey } from './meals.ts'

export function registerMealRoutes(app: Express) {
  app.get('/api/meals', async (_req, res) => {
    res.json(await meals(requestEm()))
  })

  // Body: [{ key, name }]; an empty name goes back to the default.
  app.put('/api/meals', async (req, res) => {
    const changes: unknown = req.body
    if (!Array.isArray(changes) || changes.some((meal) => !isMeal(meal?.key) || typeof meal.name !== 'string'))
      return res.status(400).json({ error: 'Send [{ key, name }] with key breakfast, lunch, dinner or snacks.' })
    const em = requestEm()
    const defaults = defaultNames()
    await em.transactional(async (em) => {
      for (const { key, name } of changes) {
        const trimmed = name.trim()
        if (trimmed && trimmed !== defaults[key as MealKey]) await em.upsert(MealName, { meal: key, name: trimmed })
        else await em.nativeDelete(MealName, { meal: key })
      }
    })
    res.json(await meals(em))
  })
}
