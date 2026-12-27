// Lists of foods with amounts, as recipes (recipe_ingredients) and combos (combo_items) keep them. Through the ORM
// (orm.ts), as your-foods.ts: written natively, read as plain rows.
import type { EntityManager } from '@mikro-orm/core'
import type { RefFood } from '../food-data/index.ts'
import { round, type Nutrients } from '../../shared/food-data/item.ts'
import { plainRows } from '../platform/orm-types.ts'
import { ComboItem, RecipeIngredient } from './entities.ts'
import { copyOfRef, foodById, foodsByIds, type YourFood } from './your-foods.ts'
import { checkedAmount, InputError, positive, scale } from '../../shared/diary/rules.ts'
import { t } from '../../shared/i18n/index.ts'

/** One item as stored: amount in the food's unit; a portion name + count only says how it was entered. */
export type ItemInput = { foodId: number; amount: number; portionName: string | null; portionCount: number | null }

/** An item as the API returns it: the food as it is now, the amount and the nutrients of that amount. */
export type Item = ItemInput & { food: YourFood; nutrients: Nutrients }

/** Where the items are: a recipe's ingredients (recipe_ingredients) or a combo's items (combo_items). */
export type ItemTable = 'ingredients' | 'comboItems'

/** The reference foods the items of a body name, by refId (as refFood answers). */
export type RefFoods = Map<string, Awaited<ReturnType<RefFood>>>

/** Looks them up for checkItems, before its transaction: one may be asked live, which must not hold it open. */
export async function refFoodsOf(items: unknown, refFood: RefFood) {
  const found: RefFoods = new Map()
  for (const item of Array.isArray(items) ? items : []) {
    const id: unknown = item?.refId
    if (typeof id === 'string' && !found.has(id)) found.set(id, await refFood(id))
  }
  return found
}

/**
 * Checks the items of a body: [{ foodId | refId, amount | portionName + portionCount }]. A reference food (refs:
 * refFoodsOf) is copied into your foods (as when logging it), so call it inside the transaction that saves the items:
 * refused ones leave no copy. noRecipes: for recipe ingredients (a recipe can't contain a recipe).
 */
export async function checkItems(em: EntityManager, items: unknown, refs: RefFoods, options: { noRecipes?: boolean } = {}) {
  if (!Array.isArray(items) || !items.length) throw new InputError(options.noRecipes ? t().diary.addIngredient : t().diary.addFood)
  const checked: ItemInput[] = []
  for (const item of items as Record<string, unknown>[]) {
    let foodId = item.foodId
    if (typeof item.refId === 'string') {
      const ref = refs.get(item.refId)
      if (!ref?.item) throw new InputError(ref?.error ? t().foods.offNotAsked : t().diary.aFoodNotFound)
      foodId = await copyOfRef(em, ref.item)
    }
    const food = await foodById(em, foodId)
    if (!food) throw new InputError(t().diary.aFoodNotFound)
    if (options.noRecipes && food.kind === 'recipe') throw new InputError(t().diary.recipeAsIngredient(food.name))
    checked.push({ foodId: food.foodId, ...itemAmount(item, food) })
  }
  return checked
}

/** { amount } (with an optional portionName + portionCount as a label), or a count of one of the food's portions. */
function itemAmount(item: Record<string, unknown>, food: YourFood) {
  const label = typeof item.portionName === 'string' && item.portionName && positive(item.portionCount ?? 1)
  if (item.amount !== undefined) {
    const amount = checkedAmount(item.amount, t().diary.amountOf(food.name))
    return { amount, portionName: label ? String(item.portionName) : null, portionCount: label ? Number(item.portionCount ?? 1) : null }
  }
  const portion = food.portions.find((p) => p.name === item.portionName)
  if (!portion || !label) throw new InputError(t().diary.amountOf(food.name))
  const count = Number(item.portionCount ?? 1)
  return { amount: checkedAmount(portion.amount * count, t().diary.amountOf(food.name)), portionName: portion.name, portionCount: count }
}

/** Replaces the items of a recipe or combo (call inside a transaction). */
export async function saveItems(em: EntityManager, table: ItemTable, ownerId: number, items: ItemInput[]) {
  const rows = items.map(({ foodId, amount, portionName, portionCount }, position) => ({ foodId, amount, portionName, portionCount, position }))
  if (table === 'ingredients') {
    await em.nativeDelete(RecipeIngredient, { recipeId: ownerId })
    for (const row of rows) await em.insert(RecipeIngredient, { recipeId: ownerId, ...row })
  } else {
    await em.nativeDelete(ComboItem, { comboId: ownerId })
    for (const row of rows) await em.insert(ComboItem, { comboId: ownerId, ...row })
  }
}

/** The items of a recipe or combo, in order. */
export async function itemsOf(em: EntityManager, table: ItemTable, ownerId: number): Promise<Item[]> {
  const order = { orderBy: { position: 'asc', id: 'asc' } } as const
  const rows =
    table === 'ingredients' ? await plainRows(em, RecipeIngredient, { recipeId: ownerId }, order) : await plainRows(em, ComboItem, { comboId: ownerId }, order)
  const foods = await foodsByIds(
    em,
    rows.map((row) => row.foodId),
  )
  return rows.map((row) => {
    const food = foods.get(row.foodId)!
    const amount = row.amount
    const nutrients = scale(food.nutrients, amount / 100)
    return {
      foodId: food.foodId,
      amount: round(amount),
      portionName: row.portionName ?? null,
      portionCount: row.portionCount ?? null,
      food,
      nutrients: roundAll(nutrients),
    }
  })
}

export function roundAll(nutrients: Nutrients): Nutrients {
  return Object.fromEntries(Object.entries(nutrients).map(([key, value]) => [key, value === null ? null : round(value)])) as Nutrients
}
