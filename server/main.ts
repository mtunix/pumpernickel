import { createApp } from './app.ts'
import { prepareAdmin } from './auth/setup.ts'
import { startPurgingDeletedAccounts } from './auth/purge.ts'
import { startPruningSignIns } from './auth/sessions.ts'
import { authSettings, passkeysOffNote } from './auth/settings.ts'
import { clientDir, serveClient } from './platform/client.ts'
import { openDatabase } from './db.ts'
import { fillAlcohol } from './diary/alcohol.ts'
import { startCompletingPastDays } from './diary/diary.ts'
import { currentFoodCountry, envFoodCountry } from './food-data/country.ts'
import { createFoodImportRunner } from './food-data/import-runner.ts'
import { foodImportMode, startFoodImportSchedule } from './food-data/import-schedule.ts'
import { startPruningIdempotencyKeys } from './platform/idempotency.ts'
import { findById } from './food-data/database.ts'
import { defaultFoodsDbPath, openFoodsStore } from './food-data/store.ts'
import { listen, listenAddress, listenPort } from './platform/listen.ts'
import { databaseConfig, makeDefaultFolder, sqlitePathOf, type Orm } from './platform/orm.ts'
import { rateLimitScale, trustProxySetting } from './platform/rate-limit.ts'
import { ntfyServers } from './reminders/ntfy.ts'
import { notifyAdmins, startReminders } from './reminders/reminders.ts'
import { storedLocale } from './settings/request-locale.ts'
import { stopOnSignals } from './platform/shutdown.ts'
import { userEm } from './platform/owner.ts'
import { firstUserId } from './platform/users.ts'

// FOOD_COUNTRY: the food country until one is picked in the app; FOOD_IMPORT: auto, manual or off (docs/reference/food-data.md, "Food data").
// RATE_LIMIT: off or a scale of the rate limits; TRUST_PROXY: the reverse proxy in front (docs/reference/rate-limits.md, "Rate limits").
// AUTH, PASSWORD_LOGIN, COOKIE_SECURE, SESSION_DAYS, PUBLIC_URL, PASSKEYS, ADMIN_USERNAME/ADMIN_PASSWORD, AUTH_HEADER,
// AUTH_TRUSTED_PROXIES, AUTH_ADMINS: signing in (docs/reference/accounts.md, "Accounts and sign-in"). LISTEN_ADDRESS:
// the address to listen on (platform/listen.ts); CLIENT_DIR: the built app (platform/client.ts). A typo stops the
// start, with what to pick from.
let countryFallback: ReturnType<typeof envFoodCountry>
let importMode: ReturnType<typeof foodImportMode>
let limitScale: number
let trustProxy: ReturnType<typeof trustProxySetting>
let database: ReturnType<typeof databaseConfig>
let auth: ReturnType<typeof authSettings>
let host: string | undefined
let port: number
let client: string
try {
  database = databaseConfig(process.env) // DATABASE_URL, else DB_PATH (orm.ts)
  countryFallback = envFoodCountry(process.env.FOOD_COUNTRY)
  importMode = foodImportMode(process.env.FOOD_IMPORT)
  limitScale = rateLimitScale(process.env.RATE_LIMIT)
  trustProxy = trustProxySetting(process.env.TRUST_PROXY)
  ntfyServers(process.env) // (a typo in NTFY_SERVERS stops the start)
  auth = authSettings(process.env)
  host = listenAddress(process.env.LISTEN_ADDRESS)
  port = listenPort(process.env.PORT)
  client = clientDir(process.env.CLIENT_DIR)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
if (trustProxy === true)
  console.warn(
    'TRUST_PROXY=true believes any X-Forwarded-For, so a client can choose its own rate limit bucket: ' +
      'set the number of proxies in front (e.g. 1) or their addresses instead.',
  )
if (limitScale === 0)
  console.warn(auth.mode === 'accounts' ? 'RATE_LIMIT=off: no rate limits, also none on failed sign-ins.' : 'RATE_LIMIT=off: no rate limits.')

// foods.db lives next to the SQLite file; with Postgres, in DB_PATH's folder (data/ by default).
const sqlitePath = database.kind === 'sqlite' ? database.path : sqlitePathOf(process.env)
// training.db: its tables brought up to date (an old SQLite file adopted first) and what every start checks (db.ts).
let orm: Orm
try {
  makeDefaultFolder(database)
  orm = await openDatabase(database, console.log)
} catch (error) {
  console.error(`The database could not be opened: ${(error as Error).message}`)
  process.exit(1)
}
// Signing in: the first admin's name and password from ADMIN_USERNAME/ADMIN_PASSWORD, or the setup link in the log, while
// no admin can sign in (auth/setup.ts). With AUTH=none nobody signs in, and every request is the first user's.
try {
  await prepareAdmin(orm, auth, console.log)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
if (auth.header)
  console.log(
    `AUTH=header: people are signed in by the proxy at ${auth.header.trustedProxies.join(', ')}, which names them in the ` +
      `header ${auth.header.header} (from any other address it is ignored); admins: ${auth.header.admins.join(', ')}.`,
  )
const passkeysNote = passkeysOffNote(auth)
if (passkeysNote) console.log(passkeysNote)
if (auth.mode === 'none')
  console.warn(
    "AUTH=none: nobody signs in; everyone who can reach this server reads and changes the first person's data. " +
      'Only on a private network (see README, "Security").',
  )

const foodsDbPath = defaultFoodsDbPath(sqlitePath)
// The food import runs in a child process (import-child.ts), one for the instance. A failed automatic one is sent to
// every admin, with their reminders and in their language (notifyAdmins). Its status texts (shown in the app) are in
// the first user's language: they are made in the child's events, which can't wait for the database, so the language
// is read here, and again whenever a language is stored (PUT /api/settings, the one place that stores it).
const instanceLocale = async () => storedLocale(userEm(orm, await firstUserId(orm.em.fork())))
let importLocale = await instanceLocale()
const importRunner = createFoodImportRunner({
  out: foodsDbPath,
  mode: importMode,
  notify: (message) => notifyAdmins(orm, message), // outside requests: an EntityManager of each admin's own
  locale: () => importLocale,
})
const languageChanged = () =>
  void instanceLocale().then(
    (locale) => (importLocale = locale),
    (error) => console.error(`The food import's language could not be read: ${(error as Error).message}`),
  )
const app = createApp(
  orm,
  { dbPath: foodsDbPath, envCountry: process.env.FOOD_COUNTRY, importRunner },
  { rateLimit: { scale: limitScale }, trustProxy, languageChanged, auth },
)
// The built React app (npm run build, or CLIENT_DIR's), index.html for its pages' addresses; behind createApp's general
// rate limit.
serveClient(app, client)
startReminders(orm) // ntfy reminders, if switched on (docs/reference/reminders.md, "Reminders")
startPruningIdempotencyKeys(orm) // answers kept for replayed offline writes go after 7 days, once an hour
startPruningSignIns(orm, auth) // ended sessions, devices nobody uses and old links, once an hour
startPurgingDeletedAccounts(orm) // accounts deleted 30 days ago, with all their data: at start, then once a day
await startCompletingPastDays(orm) // a day with entries counts as complete once it is over, unless unmarked then
// Copies of reference foods from before their alcohol was kept get it from foods.db, if it is there.
const foodsStore = openFoodsStore(foodsDbPath)
const foodsDb = foodsStore.get()
if (foodsDb) await fillAlcohol(orm, (refId) => findById(foodsDb, refId)?.alcohol ?? null)
foodsStore.close()
// Outside requests: each check reads the food country on a fork of its own.
startFoodImportSchedule(importRunner, {
  mode: importMode,
  country: async () => (await currentFoodCountry(orm.em.fork(), countryFallback)).country,
})
let server: Awaited<ReturnType<typeof listen>>
try {
  server = await listen(app, port, host)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
console.log(`pumpernickel listening on port ${port}${host ? ` of ${host}` : ''}`)
// docker stop (SIGTERM) and Ctrl-C (SIGINT): requests under way finish, the database is closed, then the process ends.
stopOnSignals({ server, closeDatabase: () => orm.close() })
