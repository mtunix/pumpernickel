// Recipes: a food of kind 'recipe' with ingredients (other foods with amounts), an optional cooked weight and an
// optional number of portions. Its nutrients per 100 g are stored on the foods row (recipe-nutrients.ts), so it is
// searched, suggested and logged like any food; logged entries keep their snapshot when the recipe changes.
// /api/recipes is in recipes.routes.ts; archiving and deleting go through /api/your-foods/:id like other foods.
// Through the ORM (orm.ts), as your-foods.ts.
import type { EntityManager } from '@mikro-orm/core'
import { foodById } from './your-foods.ts'
import { itemsOf } from './items.ts'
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
