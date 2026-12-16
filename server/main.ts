import { createApp } from './app.ts'
import { serveClient } from './client.ts'
import { openDatabase } from './db.ts'
import { startCompletingPastDays } from './diary/diary.ts'
import { currentFoodCountry, envFoodCountry } from './foods/country-setting.ts'
import { createFoodImportRunner } from './foods/import-runner.ts'
import { foodImportMode, startFoodImportSchedule } from './foods/import-schedule.ts'
import { defaultFoodsDbPath } from './foods/store.ts'
import { notify, startReminders } from './reminders.ts'
import { storedLocale } from './request-locale.ts'

// FOOD_COUNTRY: the food country until one is picked in the app; FOOD_IMPORT: auto, manual or off (docs/reference.md, "Food data").
// A typo stops the start, with what to pick from.
let countryFallback: ReturnType<typeof envFoodCountry>
let importMode: ReturnType<typeof foodImportMode>
try {
  countryFallback = envFoodCountry(process.env.FOOD_COUNTRY)
  importMode = foodImportMode(process.env.FOOD_IMPORT)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}

const port = Number(process.env.PORT ?? 3000)
const db = openDatabase(process.env.DB_PATH ?? 'data/training.db')
const foodsDbPath = defaultFoodsDbPath()
// The food import runs in a child process (import-child.ts); a failed automatic one is sent to ntfy with the reminders.
const importRunner = createFoodImportRunner({
  out: foodsDbPath,
  mode: importMode,
  notify: (message) => notify(db, message),
  locale: () => storedLocale(db), // the failure texts in the language set in the app
})
const app = createApp(db, { dbPath: foodsDbPath, envCountry: process.env.FOOD_COUNTRY, importRunner })
serveClient(app, 'dist') // the built React app (npm run build), index.html for its pages' addresses
startReminders(db) // ntfy reminders, if switched on (docs/reference.md, "Reminders")
startCompletingPastDays(db) // a day with entries counts as complete once it is over, unless unmarked then
startFoodImportSchedule(importRunner, { mode: importMode, country: () => currentFoodCountry(db, countryFallback).country })
app.listen(port, () => console.log(`pumpernickel listening on port ${port}`))
