// What a new diary entry or activity looks like before the server has it: the server's answer, worked out on the
// phone with the server's diary rules (shared/diary/rules.ts), with a temporary id (see queue.ts).
import { quickFrom, scale, snapshot } from '../../shared/diary/rules.ts'
import { round } from '../../shared/food-data/item.ts'
import { isYourFood, type AmountChoice, type Combo, type DiaryEntry, type FoodItem, type MealKey } from '../diary/diary-types.ts'
import type { CompendiumActivity, DayActivity } from '../energy/nutrition-types.ts'
import { tempId } from './queue.ts'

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
    amount: round(choice.amount),
    unit: food.unit,
    portionName: choice.portionName,
    portionCount: choice.portionCount,
    nutrients: snapshot(scale(food.nutrients, choice.amount / 100)),
    portions: food.portions,
    createdAt: new Date().toISOString(),
  }
}

/** The entry of a quick add. Throws the server's InputError for one it would refuse (no kcal, a negative value). */
export function optimisticQuick(date: string, body: { meal: MealKey; quick: { name: string; nutrients: Record<string, number | null> } }): DiaryEntry {
  const { name, nutrients } = quickFrom(body.quick)
  return {
    id: tempId(),
    date,
    meal: body.meal,
    foodId: null,
    quick: true,
    name,
    brand: null,
    amount: null,
    unit: null,
    portionName: null,
    portionCount: null,
    nutrients: snapshot(nutrients),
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

/** A manual activity; its kcal are worked out with the day's weight when shown (writes.ts). */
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
