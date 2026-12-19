// What other features use of the diary: the days' totals, the complete and the logged days and the first of them (the
// energy), the meals and when each was logged (the supplements' reminders), whether a day has entries or is complete
// (the reminders), whether any entry is stored (the setup), writing entries and foods (the ONT import), and for now the
// tables other features still read themselves (phase 5 of the restructure plan replaces those reads) and the lists of
// tables the export takes.
export { comboTables, DayStatus, DiaryEntry, diaryTables, Food, recipeTables } from './entities.ts'
export {
  completeDates,
  deleteEntry,
  diaryTotals,
  firstLoggedDate,
  hasEntries,
  insertEntry,
  loggedDates,
  loggedOrComplete,
  mealsLoggedOn,
  setDayComplete,
} from './diary.ts'
export type { NewEntry } from './diary.ts'
export { meals } from './meals.ts'
export type { MealKey } from './meals.ts'
export { createFood } from './your-foods.ts'
export type { FoodInput } from './your-foods.ts'
