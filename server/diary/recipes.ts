// Recipes: a food of kind 'recipe' with ingredients (other foods with amounts), an optional cooked weight and an
// optional number of portions. Its nutrients per 100 g are stored on the foods row (recipe-nutrients.ts), so it is
// searched, suggested and logged like any food; logged entries keep their snapshot when the recipe changes.
// /api/recipes; archiving and deleting go through /api/your-foods/:id like other foods.
// Through the ORM (orm.ts), as your-foods.ts.
import type { Express } from 'express'
import type { EntityManager } from '@mikro-orm/core'
import { nutrientKeys, type Nutrients } from '../../shared/food-data/item.ts'
import { requestEm } from '../platform/request-em.ts'
import { createFood, foodById, searchYourFoods, sendInputError } from './your-foods.ts'
import { checkItems, itemsOf, saveItems, type RefFood } from './items.ts'
import { storeRecipeNutrients } from './recipe-nutrients.ts'
import { InputError } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { plainRows } from '../platform/orm-types.ts'
import { Food } from './entities.ts'

/** A recipe as the API returns it: the food (its portions hold "Portion"), cooked weight, servings, raw weight, ingredients. */
export async function recipeById(em: EntityManager, id: number) {
  const food = await foodById(em, id)
  if (!food || food.kind !== 'recipe') return undefined
  const [row] = await plainRows(em, Food, { id: food.foodId }, { fields: ['recipeWeight', 'recipePortions'] })
  const ingredients = await itemsOf(em, 'ingredients', food.foodId)
  return {
    ...food,
    cookedWeight: row.recipeWeight ?? null, // g; null = the raw weight
    servings: row.recipePortions ?? null, // number of portions; null = none
    rawWeight: ingredients.reduce((total, ingredient) => total + ingredient.amount, 0),
    ingredients,
  }
}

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
      const ingredients = await checkItems(em, body.ingredients, options.refFood, { noRecipes: true })
      const id = await em.transactional(async (em) => {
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
      const ingredients = body.ingredients === undefined ? undefined : await checkItems(em, body.ingredients, options.refFood, { noRecipes: true })
      if (ingredients?.some((ingredient) => ingredient.foodId === id)) throw new InputError(t().diary.recipeInItself)
      await em.transactional(async (em) => {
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
