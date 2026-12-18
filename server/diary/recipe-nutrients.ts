// A recipe's nutrients per 100 g, worked out from its ingredients and stored on its foods row, so the search,
// suggestions and logging treat a recipe like any other food. Kept apart from recipes.ts so your-foods.ts can call it
// when an ingredient changes (without importing the recipe routes). Through the ORM (orm.ts), as your-foods.ts.
import type { EntityManager } from '@mikro-orm/core'
import { nutrientKeys, round, type Nutrients } from '../../shared/food-data/item.ts'
import { plainRows } from '../platform/orm-types.ts'
import { Food, FoodPortion } from './your-foods.ts'
import { RecipeIngredient } from './recipes.ts'

export type Ingredient = { amount: number; nutrients: Nutrients } // amount in the ingredient's unit, nutrients per 100

/**
 * Per 100 g of the recipe = the sum of the ingredients' nutrients ÷ the cooked weight (or, without one, the sum of
 * the raw amounts; ml count as g). A nutrient is unknown only when no ingredient knows it; otherwise the unknown
 * ones count as 0, as in the diary totals. One portion = the weight ÷ portions.
 */
export function recipeNutrients(ingredients: Ingredient[], cookedWeight: number | null, portions: number | null) {
  const raw = ingredients.reduce((total, ingredient) => total + ingredient.amount, 0)
  const weight = cookedWeight ?? raw
  const per100 = {} as Nutrients
  for (const key of nutrientKeys) {
    const known = ingredients.filter((ingredient) => ingredient.nutrients[key] !== null)
    const total = known.reduce((sum, ingredient) => sum + (ingredient.nutrients[key]! * ingredient.amount) / 100, 0)
    per100[key] = known.length && weight > 0 ? round((total * 100) / weight) : key === 'kcal' ? 0 : null
  }
  return { per100, weight, portion: portions && weight > 0 ? round(weight / portions, 1) : null }
}

/**
 * Works out a recipe's nutrients from its ingredients as they are now and stores them, with its "Portion". The
 * ingredients are added up in their order (position, then id), as SQLite read them through recipe_ingredients_recipe.
 */
export async function storeRecipeNutrients(em: EntityManager, recipeId: number) {
  const [recipe] = await plainRows(em, Food, { id: recipeId, kind: 'recipe' }, { fields: ['recipeWeight', 'recipePortions'] })
  if (!recipe) return
  const rows = await plainRows(em, RecipeIngredient, { recipeId }, { fields: ['foodId', 'amount'], orderBy: { position: 'asc', id: 'asc' } })
  const foods = new Map((await plainRows(em, Food, { id: { $in: rows.map((row) => row.foodId) } })).map((food) => [food.id, food]))
  const ingredients = rows.map((row) => {
    const food = foods.get(row.foodId)!
    return { amount: row.amount, nutrients: Object.fromEntries(nutrientKeys.map((key) => [key, food[key] ?? null])) as Nutrients }
  })
  const { per100, portion } = recipeNutrients(ingredients, recipe.recipeWeight ?? null, recipe.recipePortions ?? null)
  await em.nativeUpdate(Food, { id: recipeId }, { unit: 'g', ...per100, kcal: per100.kcal!, updatedAt: new Date().toISOString() })
  await em.nativeDelete(FoodPortion, { foodId: recipeId })
  if (portion) await em.insert(FoodPortion, { foodId: recipeId, name: 'Portion', amount: portion, position: 0 })
}

/** After a food was changed: the food itself if it is a recipe, and every recipe it is an ingredient of. */
export async function updateRecipesWith(em: EntityManager, foodId: number) {
  await storeRecipeNutrients(em, foodId)
  const recipes = await plainRows(em, RecipeIngredient, { foodId }, { fields: ['recipeId'], orderBy: { recipeId: 'asc' } })
  for (const recipeId of new Set(recipes.map((row) => row.recipeId))) await storeRecipeNutrients(em, recipeId)
}
