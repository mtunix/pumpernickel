/** The four meals, by the fixed keys they are stored and sent under, in the order of the day. */
export const mealKeys = ['breakfast', 'lunch', 'dinner', 'snacks'] as const
export type MealKey = (typeof mealKeys)[number]
