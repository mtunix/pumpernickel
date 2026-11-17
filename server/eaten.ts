import type { DatabaseSync } from 'node:sqlite'
import { addDays } from './dates.ts'

/** What was eaten, as on a German label: kcal and grams. */
export type Nutrients = {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fibre: number
  sugar: number
  saturatedFat: number
  salt: number
}

export const noNutrients: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 }

/**
 * What was eaten on each date from..to (both included, oldest first, every date listed).
 * THE DIARY IMPLEMENTS THIS: sum its entries' nutrient snapshots per date. Until the diary exists nothing is eaten.
 * Everything in the energy part (Today, weekly line, later the adaptive TDEE) reads intake only through here.
 */
export function eatenByDate(_db: DatabaseSync, from: string, to: string): ({ date: string } & Nutrients)[] {
  const days = []
  for (let date = from; date <= to; date = addDays(date, 1)) days.push({ date, ...noNutrients })
  return days
}
