// What a new diary entry or activity looks like before the server has it: the server's answer, worked out on the
// phone, with a temporary id (see queue.ts).
import { isYourFood, nutrientKeys, type AmountChoice, type Combo, type DiaryEntry, type FoodItem, type FoodNutrients, type MealKey } from '../diary-types.ts'
import type { CompendiumActivity, DayActivity } from '../nutrition-types.ts'
import { tempId } from './queue.ts'

const round = (value: number) => Math.round(value * 100) / 100

function scaled(per100: FoodNutrients, amount: number): FoodNutrients {
  return Object.fromEntries(nutrientKeys.map((key) => [key, per100[key] === null ? null : round((per100[key]! * amount) / 100)])) as FoodNutrients
}

/** The entry POST /api/days/:date/diary will create for a food. */
export function optimisticEntry(date: string, food: FoodItem, choice: AmountChoice & { meal: MealKey }): DiaryEntry {
  return {
    id: tempId(),
    date,
    meal: choice.meal,
    foodId: isYourFood(food) ? food.foodId : null,
    quick: false,
    name: food.name,
    brand: food.brand,
    amount: choice.amount,
    unit: food.unit,
    portionName: choice.portionName,
    portionCount: choice.portionCount,
    nutrients: scaled(food.nutrients, choice.amount),
    portions: food.portions,
    createdAt: new Date().toISOString(),
  }
}

/** The entry of a quick add. */
export function optimisticQuick(date: string, body: { meal: MealKey; quick: { name: string; nutrients: Record<string, number | null> } }): DiaryEntry {
  const nutrients = Object.fromEntries(nutrientKeys.map((key) => [key, body.quick.nutrients[key] ?? null])) as FoodNutrients
  return {
    id: tempId(),
    date,
    meal: body.meal,
    foodId: null,
    quick: true,
    name: body.quick.name,
    brand: null,
    amount: null,
    unit: null,
    portionName: null,
    portionCount: null,
    nutrients,
    portions: [],
    createdAt: new Date().toISOString(),
  }
}

/** The entries of logging a combo with these items. */
export function optimisticCombo(
  date: string,
  combo: Combo,
  body: { meal: MealKey; items: { foodId: number; amount: number; portionName?: string; portionCount?: number }[] },
): { entries: DiaryEntry[] } {
  const entries = body.items.flatMap((item) => {
    const food = combo.items.find((i) => i.foodId === item.foodId)?.food
    if (!food) return []
    return [
      optimisticEntry(date, food, { meal: body.meal, amount: item.amount, portionName: item.portionName ?? null, portionCount: item.portionCount ?? null }),
    ]
  })
  return { entries }
}

/** A manual activity; its kcal are worked out with the day's weight when shown (overlay.ts). */
export function optimisticActivity(activity: CompendiumActivity, minutes: number, note: string): DayActivity {
  return {
    source: 'manual',
    id: tempId(),
    code: activity.code,
    description: activity.description,
    met: activity.met,
    minutes,
    kcal: null,
    note,
    setMinutes: null,
    overridden: false,
  }
}
