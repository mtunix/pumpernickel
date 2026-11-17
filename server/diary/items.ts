// Lists of foods with amounts, as recipes (recipe_ingredients) and combos (combo_items) keep them.
import type { DatabaseSync } from 'node:sqlite'
import { round, type FoodItem, type Nutrients } from '../foods/item.ts'
import { positive, scale } from './diary.ts'
import { copyOfRef, foodById, InputError, type YourFood } from './foods.ts'

/** One item as stored: amount in the food's unit; a portion name + count only says how it was entered. */
export type ItemInput = { foodId: number; amount: number; portionName: string | null; portionCount: number | null }

/** An item as the API returns it: the food as it is now, the amount and the nutrients of that amount. */
export type Item = ItemInput & { food: YourFood; nutrients: Nutrients }

type ItemTable = { table: 'recipe_ingredients'; owner: 'recipe_id' } | { table: 'combo_items'; owner: 'combo_id' }

export type RefFood = (id: string) => Promise<FoodItem | null>

/**
 * Checks the items of a body: [{ foodId | refId, amount | portionName + portionCount }]. A reference food is copied
 * into your foods (as when logging it). noRecipes: for recipe ingredients (a recipe can't contain a recipe).
 */
export async function checkItems(db: DatabaseSync, items: unknown, refFood: RefFood, options: { noRecipes?: boolean } = {}) {
  if (!Array.isArray(items) || !items.length) throw new InputError(options.noRecipes ? 'Add at least one ingredient.' : 'Add at least one food.')
  const checked: ItemInput[] = []
  for (const item of items as Record<string, unknown>[]) {
    let foodId = Number(item.foodId)
    if (typeof item.refId === 'string') {
      const ref = await refFood(item.refId)
      if (!ref) throw new InputError('A food could not be found.')
      foodId = copyOfRef(db, ref)
    }
    const food = foodById(db, foodId)
    if (!food) throw new InputError('A food could not be found.')
    if (options.noRecipes && food.kind === 'recipe') throw new InputError(`${food.name} is a recipe; a recipe can't be an ingredient.`)
    checked.push({ foodId, ...itemAmount(item, food) })
  }
  return checked
}

/** { amount } (with an optional portionName + portionCount as a label), or a count of one of the food's portions. */
function itemAmount(item: Record<string, unknown>, food: YourFood) {
  const label = typeof item.portionName === 'string' && item.portionName && positive(item.portionCount ?? 1)
  if (item.amount !== undefined) {
    if (!positive(item.amount)) throw new InputError(`Enter the amount of ${food.name}.`)
    return { amount: item.amount, portionName: label ? String(item.portionName) : null, portionCount: label ? Number(item.portionCount ?? 1) : null }
  }
  const portion = food.portions.find((p) => p.name === item.portionName)
  if (!portion || !label) throw new InputError(`Enter the amount of ${food.name}.`)
  const count = Number(item.portionCount ?? 1)
  return { amount: portion.amount * count, portionName: portion.name, portionCount: count }
}

/** Replaces the items of a recipe or combo (call inside a transaction). */
export function saveItems(db: DatabaseSync, { table, owner }: ItemTable, ownerId: number, items: ItemInput[]) {
  db.prepare(`DELETE FROM ${table} WHERE ${owner} = ?`).run(ownerId)
  const insert = db.prepare(`INSERT INTO ${table} (${owner}, food_id, amount, portion_name, portion_count, position) VALUES (?, ?, ?, ?, ?, ?)`)
  items.forEach((item, i) => insert.run(ownerId, item.foodId, item.amount, item.portionName, item.portionCount, i))
}

/** The items of a recipe or combo, in order. */
export function itemsOf(db: DatabaseSync, { table, owner }: ItemTable, ownerId: number): Item[] {
  return db
    .prepare(`SELECT * FROM ${table} WHERE ${owner} = ? ORDER BY position, id`)
    .all(ownerId)
    .map((row) => {
      const food = foodById(db, Number(row.food_id))!
      const amount = Number(row.amount)
      const nutrients = scale(food.nutrients, amount / 100)
      return {
        foodId: food.foodId,
        amount: round(amount),
        portionName: (row.portion_name as string | null) ?? null,
        portionCount: (row.portion_count as number | null) ?? null,
        food,
        nutrients: roundAll(nutrients),
      }
    })
}

export function roundAll(nutrients: Nutrients): Nutrients {
  return Object.fromEntries(Object.entries(nutrients).map(([key, value]) => [key, value === null ? null : round(value)])) as Nutrients
}
