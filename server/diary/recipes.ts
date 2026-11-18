// Recipes: a food of kind 'recipe' with ingredients (other foods with amounts), an optional cooked weight and an
// optional number of portions. Its nutrients per 100 g are stored on the foods row (recipe-nutrients.ts), so it is
// searched, suggested and logged like any food; logged entries keep their snapshot when the recipe changes.
// /api/recipes; archiving and deleting go through /api/your-foods/:id like other foods.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { nutrientKeys, type Nutrients } from '../foods/item.ts'
import { inTransaction } from '../transaction.ts'
import { createFood, foodById, searchYourFoods, sendInputError } from './foods.ts'
import { checkItems, itemsOf, saveItems, type RefFood } from './items.ts'
import { storeRecipeNutrients } from './recipe-nutrients.ts'
import { InputError } from './rules.ts'

export const recipeSchema = `
  -- The ingredients of a recipe (foods.kind = 'recipe'). An ingredient is never a recipe itself. A food that is an
  -- ingredient is archived instead of deleted, so food_id always points to a food.
  CREATE TABLE IF NOT EXISTS recipe_ingredients (
    id INTEGER PRIMARY KEY,
    recipe_id INTEGER NOT NULL REFERENCES foods ON DELETE CASCADE,
    food_id INTEGER NOT NULL REFERENCES foods,
    amount REAL NOT NULL CHECK (amount > 0), -- in the ingredient's unit
    portion_name TEXT, -- entered as portions: amount = portion_count × that portion (just a label)
    portion_count REAL,
    position INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS recipe_ingredients_recipe ON recipe_ingredients (recipe_id, position);
  CREATE INDEX IF NOT EXISTS recipe_ingredients_food ON recipe_ingredients (food_id);
`

// On foods (see addedColumns in db.ts): recipe_weight (cooked weight in g) and recipe_portions, both optional.
export const recipeTables = ['recipe_ingredients']

const ingredientTable = { table: 'recipe_ingredients', owner: 'recipe_id' } as const

/** A recipe as the API returns it: the food (its portions hold "Portion"), cooked weight, servings, raw weight, ingredients. */
export function recipeById(db: DatabaseSync, id: number) {
  const food = foodById(db, id)
  if (!food || food.kind !== 'recipe') return undefined
  const row = db.prepare('SELECT recipe_weight, recipe_portions FROM foods WHERE id = ?').get(id)!
  const ingredients = itemsOf(db, ingredientTable, id)
  return {
    ...food,
    cookedWeight: (row.recipe_weight as number | null) ?? null, // g; null = the raw weight
    servings: (row.recipe_portions as number | null) ?? null, // number of portions; null = none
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
  if (!name) throw new InputError('Enter a name.')
  return {
    name,
    weight: 'cookedWeight' in body ? optionalPositive(body.cookedWeight, 'The cooked weight must be more than 0 g.') : (current?.cookedWeight ?? null),
    servings: 'servings' in body ? optionalPositive(body.servings, 'The number of portions must be more than 0.') : (current?.servings ?? null),
  }
}

const flag = (value: unknown, current = false) => (value === undefined ? current : value === true)
const noNutrients = Object.fromEntries(nutrientKeys.map((key) => [key, null])) as Nutrients

export function registerRecipeRoutes(app: Express, db: DatabaseSync, options: { refFood: RefFood }) {
  // ?q= filters like /api/your-foods, ?archived=1 lists the archived ones.
  app.get('/api/recipes', (req, res) => {
    const foods = searchYourFoods(db, String(req.query.q ?? ''), { archived: req.query.archived === '1' })
    res.json(foods.filter((food) => food.kind === 'recipe').map((food) => recipeById(db, food.foodId)))
  })

  app.get('/api/recipes/:id', (req, res) => {
    const recipe = recipeById(db, Number(req.params.id))
    if (recipe) res.json(recipe)
    else res.status(404).json({ error: 'No such recipe.' })
  })

  /** { name, cookedWeight?, servings?, favourite?, ingredients: [{ foodId | refId, amount | portionName + portionCount }] } */
  app.post('/api/recipes', async (req, res) => {
    const body = req.body ?? {}
    try {
      const recipe = checkRecipe(body)
      const ingredients = await checkItems(db, body.ingredients, options.refFood, { noRecipes: true })
      const id = inTransaction(db, () => {
        // A food of kind 'recipe' with no nutrients yet: storeRecipeNutrients works them out from the ingredients.
        const nutrients = { ...noNutrients, kcal: 0 }
        const food = { name: recipe.name, brand: null, unit: 'g' as const, nutrients, portions: [], barcodes: [], favourite: flag(body.favourite), archived: false }
        const id = createFood(db, food, { kind: 'recipe' })
        // recipe_weight and recipe_portions are this module's columns on foods.
        db.prepare('UPDATE foods SET recipe_weight = ?, recipe_portions = ? WHERE id = ?').run(recipe.weight, recipe.servings, id)
        saveItems(db, ingredientTable, id, ingredients)
        storeRecipeNutrients(db, id)
        return id
      })
      res.status(201).json(recipeById(db, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })

  // Takes the whole recipe or only the fields to change; the nutrients are worked out again either way.
  app.put('/api/recipes/:id', async (req, res) => {
    const id = Number(req.params.id)
    const body = req.body ?? {}
    const current = recipeById(db, id)
    if (!current) return res.status(404).json({ error: 'No such recipe.' })
    try {
      const recipe = checkRecipe(body, current)
      const ingredients = body.ingredients === undefined ? undefined : await checkItems(db, body.ingredients, options.refFood, { noRecipes: true })
      if (ingredients?.some((ingredient) => ingredient.foodId === id)) throw new InputError("A recipe can't contain itself.")
      inTransaction(db, () => {
        db.prepare('UPDATE foods SET name = ?, recipe_weight = ?, recipe_portions = ?, favourite = ?, archived = ? WHERE id = ?').run(
          recipe.name,
          recipe.weight,
          recipe.servings,
          flag(body.favourite, current.favourite) ? 1 : 0,
          flag(body.archived, current.archived) ? 1 : 0,
          id,
        )
        if (ingredients) saveItems(db, ingredientTable, id, ingredients)
        storeRecipeNutrients(db, id)
      })
      res.json(recipeById(db, id))
    } catch (error) {
      sendInputError(res, error)
    }
  })
}
