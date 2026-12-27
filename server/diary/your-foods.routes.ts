// /api/your-foods: list, create, change, archive and delete your foods (your-foods.ts reads and writes them). Also
// sendInputError, with which every route of the diary answers an input it refuses.
import type { Express, Response } from 'express'
import type { EntityManager, FilterQuery } from '@mikro-orm/core'
import { requestEm } from '../platform/request-em.ts'
import { ComboItem, DiaryEntry, Food, RecipeIngredient } from './entities.ts'
import { updateRecipesWith } from './recipe-nutrients.ts'
import { InputError } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { plainRows, rowId } from '../platform/orm-types.ts'
import { checkFood, createFood, foodById, now, searchYourFoods, updateFood } from './your-foods.ts'

export function sendInputError(res: Response, error: unknown) {
  if (!(error instanceof InputError)) throw error
  res.status(400).json({ error: error.message })
}

/** Whether any row of entity matches where. */
const anyOf = async <T extends object>(em: EntityManager, entity: Parameters<typeof plainRows<T>>[1], where: FilterQuery<T>) =>
  (await plainRows(em, entity, where, { limit: 1 })).length > 0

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
    const id = current.foodId
    try {
      const food = checkFood({ ...current, ...req.body })
      // Both or neither: a recipe's nutrients always come from its ingredients.
      await em.transactional(async (em) => {
        await updateFood(em, id, food)
        await updateRecipesWith(em, id)
      })
      res.json(await foodById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // A food that was logged, or is part of a recipe or combo, is archived instead (entries keep their snapshot
  // anyway, but stay linked; recipes and combos keep working with it).
  app.delete('/api/your-foods/:id', async (req, res) => {
    const em = requestEm()
    const id = rowId(Number(req.params.id))
    if (id === undefined) return res.status(204).end() // no food has it: nothing to delete, as SQLite found nothing
    const used =
      (await anyOf(em, DiaryEntry, { foodId: id })) || (await anyOf(em, RecipeIngredient, { foodId: id })) || (await anyOf(em, ComboItem, { foodId: id }))
    if (used) {
      await em.nativeUpdate(Food, { id }, { archived: 1, updatedAt: now() })
      return res.json({ archived: true })
    }
    await em.nativeDelete(Food, { id })
    res.status(204).end()
  })
}
