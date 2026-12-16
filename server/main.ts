import { createApp } from './app.ts'
import { serveClient } from './client.ts'
import { openDatabase } from './db.ts'
import { startCompletingPastDays } from './diary/diary.ts'
import { currentFoodCountry, envFoodCountry } from './foods/country-setting.ts'
import { createFoodImportRunner } from './foods/import-runner.ts'
import { foodImportMode, startFoodImportSchedule } from './foods/import-schedule.ts'
import { defaultFoodsDbPath } from './foods/store.ts'
import { databaseConfig, openOrm } from './orm.ts'
import { rateLimitScale, trustProxySetting } from './rate-limit.ts'
import { notify, startReminders } from './reminders.ts'
import { storedLocale } from './request-locale.ts'

// FOOD_COUNTRY: the food country until one is picked in the app; FOOD_IMPORT: auto, manual or off (docs/reference.md, "Food data").
// RATE_LIMIT: off or a scale of the rate limits; TRUST_PROXY: the reverse proxy in front (docs/reference.md, "Rate limits").
// A typo stops the start, with what to pick from.
let countryFallback: ReturnType<typeof envFoodCountry>
let importMode: ReturnType<typeof foodImportMode>
let limitScale: number
let trustProxy: ReturnType<typeof trustProxySetting>
let database: ReturnType<typeof databaseConfig>
try {
  database = databaseConfig(process.env) // DATABASE_URL, else DB_PATH (orm.ts)
  countryFallback = envFoodCountry(process.env.FOOD_COUNTRY)
  importMode = foodImportMode(process.env.FOOD_IMPORT)
  limitScale = rateLimitScale(process.env.RATE_LIMIT)
  trustProxy = trustProxySetting(process.env.TRUST_PROXY)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
if (trustProxy === true)
  console.warn(
    'TRUST_PROXY=true believes any X-Forwarded-For, so a client can choose its own rate limit bucket: ' +
      'set the number of proxies in front (e.g. 1) or their addresses instead.',
  )
if (limitScale === 0) console.warn('RATE_LIMIT=off: no rate limits.')

const port = Number(process.env.PORT ?? 3000)
// The tables not yet moved to the ORM stay in the SQLite file: DATABASE_URL's, or DB_PATH's with Postgres.
const sqlitePath = database.kind === 'sqlite' ? database.path : (process.env.DB_PATH ?? 'data/training.db')
const db = openDatabase(sqlitePath)
const orm = await openOrm(database)
const foodsDbPath = defaultFoodsDbPath(sqlitePath)
// The food import runs in a child process (import-child.ts); a failed automatic one is sent to ntfy with the reminders.
const importRunner = createFoodImportRunner({
  out: foodsDbPath,
  mode: importMode,
  notify: (message) => notify(db, message),
  locale: () => storedLocale(db), // the failure texts in the language set in the app
})
const app = createApp(
  db,
  { dbPath: foodsDbPath, envCountry: process.env.FOOD_COUNTRY, importRunner },
  { rateLimit: { scale: limitScale }, trustProxy, orm },
)
// The built React app (npm run build), index.html for its pages' addresses; behind createApp's general rate limit.
serveClient(app, 'dist')
startReminders(db) // ntfy reminders, if switched on (docs/reference.md, "Reminders")
startCompletingPastDays(db) // a day with entries counts as complete once it is over, unless unmarked then
startFoodImportSchedule(importRunner, { mode: importMode, country: () => currentFoodCountry(db, countryFallback).country })
app.listen(port, () => console.log(`pumpernickel listening on port ${port}`))
