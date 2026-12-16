import { createApp } from './app.ts'
import { serveClient } from './client.ts'
import { openDatabase } from './db.ts'
import { startCompletingPastDays } from './diary/diary.ts'
import { envFoodCountry } from './foods/country-setting.ts'
import { defaultFoodsDbPath } from './foods/store.ts'
import { startReminders } from './reminders.ts'

// FOOD_COUNTRY: the food country until one is picked in the app (README "Food data"); a typo stops the start, with
// the codes to pick from.
try {
  envFoodCountry(process.env.FOOD_COUNTRY)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}

const port = Number(process.env.PORT ?? 3000)
const db = openDatabase(process.env.DB_PATH ?? 'data/training.db')
const app = createApp(db, { dbPath: defaultFoodsDbPath(), envCountry: process.env.FOOD_COUNTRY })
serveClient(app, 'dist') // the built React app (npm run build), index.html for its pages' addresses
startReminders(db) // ntfy reminders, if switched on (see README)
startCompletingPastDays(db) // a day with entries counts as complete once it is over, unless unmarked then
app.listen(port, () => console.log(`training listening on port ${port}`))
