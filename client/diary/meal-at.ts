import type { MealKey } from './diary-types.ts'

/** The meal one most likely logs at this hour (0–23), for a sheet opened with no meal tapped. */
export function mealAt(hour: number): MealKey {
  if (hour >= 4 && hour < 11) return 'breakfast'
  if (hour >= 11 && hour < 15) return 'lunch'
  if (hour >= 17 && hour < 22) return 'dinner'
  return 'snacks'
}
