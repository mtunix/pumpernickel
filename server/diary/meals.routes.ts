// GET/PUT /api/meals: the meals with their names, and renaming them (meals.ts reads and writes them).
import type { Express } from 'express'
import { requestEm } from '../platform/request-em.ts'
import { isMeal, meals, renameMeals } from './meals.ts'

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
    await renameMeals(em, changes)
    res.json(await meals(em))
  })
}
