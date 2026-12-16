import { createApp } from './app.ts'
import { serveClient } from './client.ts'
import { openDatabase } from './db.ts'
import { startCompletingPastDays } from './diary/diary.ts'
import { currentFoodCountry, envFoodCountry } from './foods/country-setting.ts'
import { createFoodImportRunner } from './foods/import-runner.ts'
import { foodImportMode, startFoodImportSchedule } from './foods/import-schedule.ts'
import { defaultFoodsDbPath } from './foods/store.ts'
import { databaseConfig, openPostgres, ormOn, type Orm } from './orm.ts'
import { rateLimitScale, trustProxySetting } from './rate-limit.ts'
import { notify, startReminders } from './reminders.ts'
import { localeWithoutRequest, storedLocale } from './request-locale.ts'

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
// The SQLite file: its tables brought up to date (an old file adopted) on the one connection that node:sqlite and the
// ORM share (db.ts). With Postgres, the modules not yet moved to the ORM still keep their tables in the SQLite file at
// DB_PATH (orm.ts); only the moved ones use Postgres, which is opened first: what every start checks (db.ts
// startDatabase) looks there.
const sqlitePath = database.kind === 'sqlite' ? database.path : (process.env.DB_PATH ?? 'data/training.db')
let db: Awaited<ReturnType<typeof openDatabase>>
let orm: Orm
try {
  if (database.kind === 'postgres') {
    orm = await openPostgres(database.url, console.log)
    db = await openDatabase(sqlitePath, console.log, orm)
  } else {
    db = await openDatabase(sqlitePath, console.log)
    orm = ormOn(db)
  }
} catch (error) {
  console.error(`The database could not be opened: ${(error as Error).message}`)
  process.exit(1)
}
const foodsDbPath = defaultFoodsDbPath(sqlitePath)
// The food import runs in a child process (import-child.ts); a failed automatic one is sent to ntfy with the reminders.
// Its failure texts are in the language set in the app. They are made in the child's events, which can't wait for the
// database: so the language is read once here, and kept as it is changed (PUT /api/settings, the one place that
// stores it).
let importLocale = await storedLocale(orm.em.fork())
const importRunner = createFoodImportRunner({
  out: foodsDbPath,
  mode: importMode,
  notify: (message) => notify(orm.em.fork(), message), // outside requests: a fork of its own
  locale: () => importLocale,
})
const app = createApp(
  db,
  { dbPath: foodsDbPath, envCountry: process.env.FOOD_COUNTRY, importRunner },
  { rateLimit: { scale: limitScale }, trustProxy, orm, languageChanged: (setting) => (importLocale = localeWithoutRequest(setting)) },
)
// The built React app (npm run build), index.html for its pages' addresses; behind createApp's general rate limit.
serveClient(app, 'dist')
startReminders(orm) // ntfy reminders, if switched on (docs/reference.md, "Reminders")
await startCompletingPastDays(orm) // a day with entries counts as complete once it is over, unless unmarked then
// Outside requests: each check reads the food country on a fork of its own.
startFoodImportSchedule(importRunner, {
  mode: importMode,
  country: async () => (await currentFoodCountry(orm.em.fork(), countryFallback)).country,
})
app.listen(port, () => console.log(`pumpernickel listening on port ${port}`))
