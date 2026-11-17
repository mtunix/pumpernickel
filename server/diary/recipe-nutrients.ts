// A recipe's nutrients per 100 g, worked out from its ingredients and stored on its foods row, so the search,
// suggestions and logging treat a recipe like any other food. Kept apart from recipes.ts so foods.ts can call it
// when an ingredient changes (without importing the recipe routes).
import type { DatabaseSync } from 'node:sqlite'
import { nutrientKeys, round, type Nutrients } from '../foods/item.ts'

const columns = nutrientKeys.map((key) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`))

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

/** Works out a recipe's nutrients from its ingredients as they are now and stores them, with its "Portion". */
export function storeRecipeNutrients(db: DatabaseSync, recipeId: number) {
  const recipe = db.prepare("SELECT recipe_weight, recipe_portions FROM foods WHERE id = ? AND kind = 'recipe'").get(recipeId)
  if (!recipe) return
  const ingredients = db
    .prepare(`SELECT i.amount, ${columns.map((column) => `f.${column}`).join(', ')} FROM recipe_ingredients i JOIN foods f ON f.id = i.food_id WHERE i.recipe_id = ?`)
    .all(recipeId)
    .map((row) => ({
      amount: Number(row.amount),
      nutrients: Object.fromEntries(nutrientKeys.map((key, i) => [key, row[columns[i]] as number | null])) as Nutrients,
    }))
  const { per100, portion } = recipeNutrients(ingredients, recipe.recipe_weight as number | null, recipe.recipe_portions as number | null)
  db.prepare(`UPDATE foods SET unit = 'g', ${columns.map((column) => `${column} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(
    ...nutrientKeys.map((key) => per100[key]),
    new Date().toISOString(),
    recipeId,
  )
  db.prepare('DELETE FROM food_portions WHERE food_id = ?').run(recipeId)
  if (portion) db.prepare("INSERT INTO food_portions (food_id, name, amount, position) VALUES (?, 'Portion', ?, 0)").run(recipeId, portion)
}

/** After a food was changed: the food itself if it is a recipe, and every recipe it is an ingredient of. */
export function updateRecipesWith(db: DatabaseSync, foodId: number) {
  storeRecipeNutrients(db, foodId)
  for (const row of db.prepare('SELECT DISTINCT recipe_id FROM recipe_ingredients WHERE food_id = ?').all(foodId)) {
    storeRecipeNutrients(db, Number(row.recipe_id))
  }
}
