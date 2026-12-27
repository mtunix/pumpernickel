// Recipes: a food of kind 'recipe' with ingredients (other foods with amounts), an optional cooked weight and an
// optional number of portions. Its nutrients per 100 g are stored on the foods row (recipe-nutrients.ts), so it is
// searched, suggested and logged like any food; logged entries keep their snapshot when the recipe changes.
// /api/recipes is in recipes.routes.ts; archiving and deleting go through /api/your-foods/:id like other foods.
// Through the ORM (orm.ts), as your-foods.ts.
import type { EntityManager } from '@mikro-orm/core'
import type { RefFood } from '../food-data/index.ts'
import { nutrientsOf } from '../../shared/food-data/item.ts'
import { InputError } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { createFood, foodById, searchYourFoods } from './your-foods.ts'
import { checkItems, itemsOf, refFoodsOf, saveItems } from './items.ts'
import { storeRecipeNutrients } from './recipe-nutrients.ts'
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

export type Recipe = NonNullable<Awaited<ReturnType<typeof recipeById>>>

/** Your recipes matching query (all when it is empty), ranked as your foods are. */
export async function searchRecipes(em: EntityManager, query: string, archived: boolean) {
  const recipes: Recipe[] = []
  for (const food of await searchYourFoods(em, query, { archived })) if (food.kind === 'recipe') recipes.push((await recipeById(em, food.foodId))!)
  return recipes
}

function optionalPositive(value: unknown, message: string) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new InputError(message)
  return value
}

/** Name, cooked weight and portions of a body; fields left out keep their current value. */
function checkRecipe(body: Record<string, unknown>, current?: Recipe) {
  const name = typeof body.name === 'string' ? body.name.trim() : (current?.name ?? '')
  if (!name) throw new InputError(t().diary.enterName)
  return {
    name,
    recipeWeight: 'cookedWeight' in body ? optionalPositive(body.cookedWeight, t().diary.cookedWeight) : (current?.cookedWeight ?? null),
    recipePortions: 'servings' in body ? optionalPositive(body.servings, t().diary.servings) : (current?.servings ?? null),
  }
}

/** Saves a recipe (body: POST /api/recipes, unchecked); returns its food's id. Throws an InputError for what it refuses. */
export async function addRecipe(em: EntityManager, body: Record<string, unknown>, refFood: RefFood) {
  const { name, ...columns } = checkRecipe(body)
  const refs = await refFoodsOf(body.ingredients, refFood)
  return em.transactional(async (em) => {
    const ingredients = await checkItems(em, body.ingredients, refs, { noRecipes: true })
    // A food of kind 'recipe' with no nutrients yet: storeRecipeNutrients works them out from the ingredients.
    const food = {
      name,
      brand: null,
      unit: 'g' as const,
      nutrients: nutrientsOf({ kcal: 0 }),
      portions: [],
      barcodes: [],
      favourite: body.favourite === true,
      archived: false,
    }
    const id = await createFood(em, food, { kind: 'recipe' })
    await em.nativeUpdate(Food, { id }, columns)
    await saveItems(em, 'ingredients', id, ingredients)
    await storeRecipeNutrients(em, id)
    return id
  })
}

/**
 * Changes the fields of a recipe the body has (PUT /api/recipes/:id, unchecked); its nutrients are worked out again
 * either way. Throws an InputError for what it refuses.
 */
export async function changeRecipe(em: EntityManager, current: Recipe, body: Record<string, unknown>, refFood: RefFood) {
  const id = current.foodId
  const columns = checkRecipe(body, current)
  const flag = (value: unknown, old: boolean) => ((value === undefined ? old : value === true) ? 1 : 0)
  const refs = await refFoodsOf(body.ingredients, refFood)
  await em.transactional(async (em) => {
    const ingredients = body.ingredients === undefined ? undefined : await checkItems(em, body.ingredients, refs, { noRecipes: true })
    if (ingredients?.some((ingredient) => ingredient.foodId === id)) throw new InputError(t().diary.recipeInItself)
    await em.nativeUpdate(Food, { id }, { ...columns, favourite: flag(body.favourite, current.favourite), archived: flag(body.archived, current.archived) })
    if (ingredients) await saveItems(em, 'ingredients', id, ingredients)
    await storeRecipeNutrients(em, id)
  })
}
