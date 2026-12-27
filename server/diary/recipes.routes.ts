// /api/recipes: list, read, create and change recipes (recipes.ts reads and writes them).
import type { Express } from 'express'
import type { RefFood } from '../food-data/index.ts'
import { requestEm } from '../platform/request-em.ts'
import { sendInputError } from './your-foods.routes.ts'
import { t } from '../../shared/i18n/index.ts'
import { addRecipe, changeRecipe, recipeById, searchRecipes } from './recipes.ts'

export function registerRecipeRoutes(app: Express, options: { refFood: RefFood }) {
  // ?q= filters like /api/your-foods, ?archived=1 lists the archived ones.
  app.get('/api/recipes', async (req, res) => {
    res.json(await searchRecipes(requestEm(), String(req.query.q ?? ''), req.query.archived === '1'))
  })

  app.get('/api/recipes/:id', async (req, res) => {
    const recipe = await recipeById(requestEm(), Number(req.params.id))
    if (recipe) res.json(recipe)
    else res.status(404).json({ error: t().diary.noSuchRecipe })
  })

  /** { name, cookedWeight?, servings?, favourite?, ingredients: [{ foodId | refId, amount | portionName + portionCount }] } */
  app.post('/api/recipes', async (req, res) => {
    const em = requestEm()
    try {
      const id = await addRecipe(em, req.body ?? {}, options.refFood)
      res.status(201).json(await recipeById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Takes the whole recipe or only the fields to change.
  app.put('/api/recipes/:id', async (req, res) => {
    const em = requestEm()
    const current = await recipeById(em, Number(req.params.id))
    if (!current) return res.status(404).json({ error: t().diary.noSuchRecipe })
    try {
      await changeRecipe(em, current, req.body ?? {}, options.refFood)
      res.json(await recipeById(em, current.foodId))
    } catch (error) {
      sendInputError(res, error)
    }
  })
}
