// What other features use of the diary: the days' totals, the complete and the logged days and the first of them (the
// energy), the meals and when each was logged (the supplements' reminders), whether a day has entries or is complete
// (the reminders), whether any entry is stored (the setup), reading and writing entries, foods and day marks (the ONT
// import), and the lists of tables the export takes. Not the tables: other features read and write them through these
// functions.
export { comboTables, diaryTables, recipeTables } from './entities.ts'
export {
  completeDates,
  deleteEntry,
  diaryTotals,
  entryIdsAndDates,
  entryIdsOn,
  firstLoggedDate,
  hasEntries,
  insertEntry,
  isMarked,
  loggedDates,
  loggedOrComplete,
  mealsLoggedOn,
  setDayComplete,
} from './diary.ts'
export type { NewEntry } from './diary.ts'
export { meals } from './meals.ts'
export type { MealKey } from './meals.ts'
export { createFood, yourFoodIds } from './your-foods.ts'
export type { FoodInput } from './your-foods.ts'
