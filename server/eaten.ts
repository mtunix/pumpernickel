import type { DatabaseSync } from 'node:sqlite'
import { diaryTotals } from './diary/diary.ts'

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
 * What was eaten on each date from..to (both included, oldest first, every date listed): the sums of the diary
 * entries' nutrient snapshots (unknown values count as 0). Everything in the energy part (Today, weekly line,
 * later the adaptive TDEE) reads intake only through here.
 */
export function eatenByDate(db: DatabaseSync, from: string, to: string): ({ date: string } & Nutrients)[] {
  return diaryTotals(db, from, to)
}
