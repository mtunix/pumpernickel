import {
  CheckConstraintViolationException,
  ForeignKeyConstraintViolationException,
  NotNullConstraintViolationException,
  UniqueConstraintViolationException,
} from '@mikro-orm/core'
import express, { type NextFunction, type Request, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import type { DatabaseSync } from 'node:sqlite'
import { registerActivityRoutes } from './activities/activities.ts'
import { registerAdaptiveRoutes } from './adaptive.ts'
import { registerBodyRoutes } from './body.ts'
import { comboTables, registerComboRoutes } from './diary/combos.ts'
import { diaryTables, registerDiaryRoutes } from './diary/diary.ts'
import { yourFoodsHook } from './diary/foods.ts'
import { recipeTables, registerRecipeRoutes } from './diary/recipes.ts'
import { registerEnergyRoutes } from './energy-api.ts'
import { currentFoodCountry, envFoodCountry, registerFoodCountryRoutes } from './foods/country-setting.ts'
import { registerFoodImportRoutes } from './foods/import-runner.ts'
import { registerFoodRoutes, type FoodOptions } from './foods/routes.ts'
import { importTables } from './import-ont/import.ts'
import { registerOntImportRoutes } from './import-ont/routes.ts'
import { registerNutritionHistoryRoutes } from './nutrition-history.ts'
import { ormOn, type Orm } from './orm.ts'
import { idempotency } from './idempotency.ts'
import { registerReminderRoutes, reminderTables } from './reminders.ts'
import { ormContext, requestEm } from './request-em.ts'
import { rateLimitOptions, type RateLimitSettings, type TrustProxy } from './rate-limit.ts'
import { localeMiddleware, localeOf, withLocale } from './request-locale.ts'
import { registerAppSettingsRoutes, settingsTables } from './settings.ts'
import { registerSetupRoutes } from './setup.ts'
import { registerSupplementRoutes, supplementTables } from './supplements.ts'
import { logTables, registerLogRoutes } from './training/log.ts'
import { planTables, registerPlanRoutes } from './training/plan.ts'
import { recordTables, registerRecordRoutes } from './training/records.ts'
import { registerSettingRoutes, settingTables } from './training/setting.ts'
import { appVersion } from './version.ts'
import { registerWaistRoutes, waistTables } from './waist.ts'
import { t } from './i18n/index.ts'

export type AppOptions = {
  /** Rate limits (rate-limit.ts): default the real ones; tests pass other numbers, RATE_LIMIT a scale or off. */
  rateLimit?: RateLimitSettings
  /** Express's 'trust proxy' (TRUST_PROXY, see trustProxySetting): which X-Forwarded-For to believe. Default none. */
  trustProxy?: TrustProxy
  /** The ORM for the tables that have moved to it (orm.ts): main.ts opens it. Default one on db's own connection. */
  orm?: Orm
}

export function createApp(db: DatabaseSync, foods: FoodOptions = {}, options: AppOptions = {}) {
  const app = express()
  app.set('trust proxy', options.trustProxy ?? false)
  const orm = options.orm ?? ormOn(db)

  // Rate limits first, before anything reads a body or the database (docs/reference.md, "Rate limits"). The general
  // one covers every request, also the built app that main.ts adds after the API (client.ts); the stricter ones
  // count only their routes, on top. A 429 is in the request's language like the other errors.
  // (Before the request's own EntityManager exists, ormContext below: so the 429 reads the language on a fork of its own.)
  const limits = rateLimitOptions(options.rateLimit ?? {}, async (req, minutes) =>
    withLocale(await localeOf(orm.em.fork(), req), () => t().tooManyRequests(minutes)),
  )
  app.use(rateLimit(limits.general))
  app.post('/api/import/ont', rateLimit(limits.ontImport))
  app.post('/api/foods/import', rateLimit(limits.foodImport))
  app.get(/^\/api\/export/i, rateLimit(limits.export)) // i: Express matches the export routes regardless of case too
  const live = rateLimit(limits.live)
  app.get(['/api/foods/barcode/:code', '/api/foods/search-other', '/api/foods/ref/:id'], live)
  app.post('/api/reminders/test', live)

  app.use(express.json())
  // Each request its own EntityManager (request-em.ts); after express.json, whose callback would leave its context.
  app.use(ormContext(orm))
  app.use(localeMiddleware()) // the request's language & format for its messages (request-locale.ts)
  app.use(idempotency()) // replayed offline writes are answered from the table instead of run twice

  // The Docker healthcheck asks only for a 200; More → About shows the version (server/version.ts).
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, version: appVersion() })
  })

  app.get('/api/export.json', (_req, res) => {
    const tables = [
      ...planTables,
      ...logTables,
      ...recordTables,
      ...settingTables,
      'profile',
      'weights',
      'activities',
      'training_minutes',
      ...diaryTables,
      ...recipeTables,
      ...comboTables,
      ...waistTables,
      ...reminderTables,
      ...supplementTables,
      ...settingsTables,
      ...importTables, // keeps a re-import after a restore from adding everything again
    ]
    // food_barcodes.barcode_key is left out: it is only the barcode without its leading zeros (diary/foods.ts), and
    // the export stays as it was before the column.
    const columns: Record<string, string> = { food_barcodes: 'barcode, food_id' }
    const data = Object.fromEntries(tables.map((table) => [table, db.prepare(`SELECT ${columns[table] ?? '*'} FROM ${table}`).all()]))
    res.attachment(`training-${new Date().toISOString().slice(0, 10)}.json`).send(JSON.stringify(data, null, 2))
  })

  registerPlanRoutes(app, db)
  registerLogRoutes(app, db)
  registerRecordRoutes(app, db)
  registerSettingRoutes(app, db)
  registerBodyRoutes(app)
  registerActivityRoutes(app, db)
  registerEnergyRoutes(app, db)
  // The food country: stored in the app, else FOOD_COUNTRY (foods.envCountry), else Germany; asked per request.
  const countryDefault = envFoodCountry(foods.envCountry)
  registerFoodCountryRoutes(app, countryDefault)
  const country = async () => (await currentFoodCountry(requestEm(), countryDefault)).country
  const { refFood, foodsStatus } = registerFoodRoutes(app, { yours: yourFoodsHook(db), country, ...foods })
  registerFoodImportRoutes(app, foods.importRunner, country)
  registerDiaryRoutes(app, db, { refFood })
  registerRecipeRoutes(app, db, { refFood })
  registerComboRoutes(app, db, { refFood })
  registerAdaptiveRoutes(app, db)
  registerNutritionHistoryRoutes(app, db)
  registerOntImportRoutes(app, db)
  registerWaistRoutes(app)
  registerSupplementRoutes(app)
  registerReminderRoutes(app, { fetch: foods.fetch })
  registerSetupRoutes(app, db, { foodsStatus })
  registerAppSettingsRoutes(app)

  // Constraint violations (duplicate or empty names) are the user's input, not a server fault.
  app.use((error: Error & { code?: string }, _req: Request, res: Response, next: NextFunction) => {
    const failed = sqliteMessage(error)
    if (failed === undefined) return next(error)
    const message = failed.startsWith('UNIQUE') ? t().nameTaken : failed
    res.status(400).json({ error: message })
  })

  return app
}

/**
 * The message of a database error the handler above answers with a 400: any error of SQLite's (node:sqlite's
 * message, which the ORM keeps), and Postgres's constraint violations in SQLite's words, so an answer does not
 * depend on the database (and shows no SQL). undefined for anything else: a server fault.
 */
function sqliteMessage(error: Error & { code?: string }) {
  if (error.code === 'ERR_SQLITE_ERROR') return error.message
  const { constraint, table, column } = error as { constraint?: string; table?: string; column?: string }
  if (error instanceof UniqueConstraintViolationException) return `UNIQUE constraint failed: ${table}`
  if (error instanceof CheckConstraintViolationException) return `CHECK constraint failed: ${constraint}`
  if (error instanceof NotNullConstraintViolationException) return `NOT NULL constraint failed: ${table}.${column}`
  if (error instanceof ForeignKeyConstraintViolationException) return 'FOREIGN KEY constraint failed'
  return undefined
}
