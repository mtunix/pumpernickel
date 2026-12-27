// /api/recipes: list, read, create and change recipes, their name, cooked weight, portions and ingredients checked
// here (recipes.ts reads them).
import type { Express } from 'express'
import { nutrientKeys, type Nutrients } from '../../shared/food-data/item.ts'
import type { RefFood } from '../food-data/index.ts'
import { requestEm } from '../platform/request-em.ts'
import { createFood, searchYourFoods } from './your-foods.ts'
import { sendInputError } from './your-foods.routes.ts'
import { checkItems, refFoodsOf, saveItems } from './items.ts'
import { storeRecipeNutrients } from './recipe-nutrients.ts'
import { InputError } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { Food } from './entities.ts'
import { recipeById } from './recipes.ts'

const optionalPositive = (value: unknown, message: string) => {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new InputError(message)
  return value
}

/** Name, cooked weight and portions of a body; fields left out keep their current value. */
function checkRecipe(body: Record<string, unknown>, current?: { name: string; cookedWeight: number | null; servings: number | null }) {
  const name = typeof body.name === 'string' ? body.name.trim() : (current?.name ?? '')
  if (!name) throw new InputError(t().diary.enterName)
  return {
    name,
    weight: 'cookedWeight' in body ? optionalPositive(body.cookedWeight, t().diary.cookedWeight) : (current?.cookedWeight ?? null),
    servings: 'servings' in body ? optionalPositive(body.servings, t().diary.servings) : (current?.servings ?? null),
  }
}

const flag = (value: unknown, current = false) => (value === undefined ? current : value === true)
const noNutrients = Object.fromEntries(nutrientKeys.map((key) => [key, null])) as Nutrients

export function registerRecipeRoutes(app: Express, options: { refFood: RefFood }) {
  // ?q= filters like /api/your-foods, ?archived=1 lists the archived ones.
  app.get('/api/recipes', async (req, res) => {
    const em = requestEm()
    const foods = await searchYourFoods(em, String(req.query.q ?? ''), { archived: req.query.archived === '1' })
    const recipes = []
    for (const food of foods) if (food.kind === 'recipe') recipes.push(await recipeById(em, food.foodId))
    res.json(recipes)
  })

  app.get('/api/recipes/:id', async (req, res) => {
    const recipe = await recipeById(requestEm(), Number(req.params.id))
    if (recipe) res.json(recipe)
    else res.status(404).json({ error: t().diary.noSuchRecipe })
  })

  /** { name, cookedWeight?, servings?, favourite?, ingredients: [{ foodId | refId, amount | portionName + portionCount }] } */
  app.post('/api/recipes', async (req, res) => {
    const em = requestEm()
    const body = req.body ?? {}
    try {
      const recipe = checkRecipe(body)
      const refs = await refFoodsOf(body.ingredients, options.refFood)
      const id = await em.transactional(async (em) => {
        const ingredients = await checkItems(em, body.ingredients, refs, { noRecipes: true })
        // A food of kind 'recipe' with no nutrients yet: storeRecipeNutrients works them out from the ingredients.
        const nutrients = { ...noNutrients, kcal: 0 }
        const food = {
          name: recipe.name,
          brand: null,
          unit: 'g' as const,
          nutrients,
          portions: [],
          barcodes: [],
          favourite: flag(body.favourite),
          archived: false,
        }
        const id = await createFood(em, food, { kind: 'recipe' })
        // recipe_weight and recipe_portions are this module's columns on foods.
        await em.nativeUpdate(Food, { id }, { recipeWeight: recipe.weight, recipePortions: recipe.servings })
        await saveItems(em, 'ingredients', id, ingredients)
        await storeRecipeNutrients(em, id)
        return id
      })
      res.status(201).json(await recipeById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Takes the whole recipe or only the fields to change; the nutrients are worked out again either way.
  app.put('/api/recipes/:id', async (req, res) => {
    const em = requestEm()
    const body = req.body ?? {}
    const current = await recipeById(em, Number(req.params.id))
    if (!current) return res.status(404).json({ error: t().diary.noSuchRecipe })
    const id = current.foodId
    try {
      const recipe = checkRecipe(body, current)
      const refs = await refFoodsOf(body.ingredients, options.refFood)
      await em.transactional(async (em) => {
        const ingredients = body.ingredients === undefined ? undefined : await checkItems(em, body.ingredients, refs, { noRecipes: true })
        if (ingredients?.some((ingredient) => ingredient.foodId === id)) throw new InputError(t().diary.recipeInItself)
        await em.nativeUpdate(
          Food,
          { id },
          {
            name: recipe.name,
            recipeWeight: recipe.weight,
            recipePortions: recipe.servings,
            favourite: flag(body.favourite, current.favourite) ? 1 : 0,
            archived: flag(body.archived, current.archived) ? 1 : 0,
          },
        )
        if (ingredients) await saveItems(em, 'ingredients', id, ingredients)
        await storeRecipeNutrients(em, id)
      })
      res.json(await recipeById(em, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })
}
