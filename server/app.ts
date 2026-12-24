import {
  CheckConstraintViolationException,
  ForeignKeyConstraintViolationException,
  NotNullConstraintViolationException,
  UniqueConstraintViolationException,
} from '@mikro-orm/core'
import express, { type NextFunction, type Request, type Response } from 'express'
import { rateLimit, type Options as RateLimitGroup } from 'express-rate-limit'
import { registerActivityRoutes } from './activities/activities.routes.ts'
import { registerAdaptiveRoutes } from './energy/adaptive.routes.ts'
import { registerBodyRoutes } from './body/body.routes.ts'
import { registerComboRoutes } from './diary/combos.routes.ts'
import { registerDiaryRoutes } from './diary/diary.routes.ts'
import { yourFoodsHook } from './diary/your-foods.ts'
import { registerRecipeRoutes } from './diary/recipes.routes.ts'
import { registerEnergyRoutes } from './energy/energy.routes.ts'
import { startUser } from './db.ts'
import { registerExportRoutes } from './export/export.routes.ts'
import { currentFoodCountry, envFoodCountry } from './food-data/country.ts'
import { registerFoodCountryRoutes } from './food-data/country.routes.ts'
import { registerFoodImportRoutes } from './food-data/import-runner.routes.ts'
import { registerFoodRoutes, type FoodOptions } from './food-data/foods.routes.ts'
import { registerOntImportRoutes } from './import-ont/import.routes.ts'
import { registerNutritionHistoryRoutes } from './energy/nutrition-history.routes.ts'
import type { Orm } from './platform/orm.ts'
import { idempotency } from './platform/idempotency.ts'
import { withSecurityHeaders } from './platform/headers.ts'
import { registerReminderRoutes } from './reminders/reminders.routes.ts'
import { firstUserOfRequest, ormContext, requestEm, type UserOfRequest } from './platform/request-em.ts'
import { requirePerson } from './auth/guards.ts'
import { asUser } from './platform/owner.ts'
import { normalUsername } from './platform/users.ts'
import { registerPeopleRoutes } from './auth/people.ts'
import { registerAccountRoutes, registerSignInRoutes, type SignInOptions } from './auth/auth.routes.ts'
import { csrfGuard } from './auth/csrf.ts'
import { headerSignIn } from './auth/header.ts'
import { oidcProvider, registerIdentityRoutes, registerOidcRoutes } from './auth/oidc.ts'
import { registerPasskeyFlowRoutes, registerPasskeyRoutes } from './auth/passkeys.ts'
import { registerPinRoutes, registerSwitchRoutes } from './auth/switch.ts'
import { deviceSessions, personIdOf } from './auth/sessions.ts'
import { apiTokens, registerApiTokenRoutes, tokenRefuses, tokenScope } from './auth/api-tokens.ts'
import { knownDevice } from './auth/known-devices.ts'
import { authSettings, type AuthSettings } from './auth/settings.ts'
import { rateLimitOptions, type RateLimitSettings, type TrustProxy } from './platform/rate-limit.ts'
import { localeMiddleware, localeOf, withLocale } from './settings/request-locale.ts'
import { registerAppSettingsRoutes, type SettingsOptions } from './settings/settings.routes.ts'
import { registerSetupRoutes } from './setup/setup.routes.ts'
import { registerSupplementRoutes } from './supplements/supplements.routes.ts'
import { registerBandRoutes } from './training/bands.routes.ts'
import { registerExerciseRoutes } from './training/exercises.routes.ts'
import { registerLogRoutes } from './training/log.routes.ts'
import { trainingDates } from './training/log.ts'
import { registerPlanRoutes } from './training/plan.routes.ts'
import { registerRecordRoutes } from './training/records.routes.ts'
import { registerSettingRoutes } from './training/setting.routes.ts'
import { appVersion } from './platform/version.ts'
import { registerWaistRoutes } from './body/waist.routes.ts'
import { t } from '../shared/i18n/index.ts'

export type AppOptions = {
  /** Rate limits (rate-limit.ts): default the real ones; tests pass other numbers, RATE_LIMIT a scale or off. */
  rateLimit?: RateLimitSettings
  /** Express's 'trust proxy' (TRUST_PROXY, see trustProxySetting): which X-Forwarded-For to believe. Default none. */
  trustProxy?: TrustProxy
  /** Told the language setting whenever it is stored (PUT /api/settings). */
  languageChanged?: SettingsOptions['languageChanged']
  /**
   * How people sign in (auth/settings.ts, from the environment in main.ts). Default: as with no settings at all,
   * AUTH=accounts with passwords, so an app made without saying is never open to everyone.
   */
  auth?: AuthSettings
  /** Hears what the log should have (a claimed setup, a sign-in link used, a change refused as another site's). Default console.log. */
  log?: (message: string) => void
}

/** The app on training.db (orm: main.ts opens it, db.ts) and foods.db (foods). */
export function createApp(orm: Orm, foods: FoodOptions = {}, options: AppOptions = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.use(withSecurityHeaders) // on every answer, the built app's files and refusals too (platform/headers.ts)
  app.set('trust proxy', options.trustProxy ?? false)
  const auth = options.auth ?? authSettings({})
  const log = options.log ?? console.log
  // The OpenID Connect provider (OIDC_*): its discovery begins now, and a provider that can't be reached never stops
  // the start (auth/oidc.ts).
  const signIn: SignInOptions = { settings: auth, log, oidc: auth.oidc && oidcProvider(auth.oidc, log), startUser }
  // Who a request is for (request-em.ts): with AUTH=accounts the person of the device's active session, if any
  // (auth/sessions.ts, found first of all: the rate limits count per person), or of the API token the request has
  // instead (auth/api-tokens.ts: a request with a Bearer token is never the cookie's); with AUTH=header the person the
  // trusted proxy's header names (auth/header.ts, found as early); with AUTH=none the first user, always.
  const userOf: UserOfRequest = auth.mode === 'none' ? firstUserOfRequest : async (req) => personIdOf(req)
  if (auth.mode === 'accounts') app.use(apiTokens(orm), deviceSessions(orm, auth))
  if (auth.mode === 'header') app.use(headerSignIn(orm, signIn))

  // Rate limits first, before anything reads a body or the database but the device's session above, one look-up by
  // the cookie (or the API token's, by the token) (docs/reference/rate-limits.md, "Rate limits"). The general
  // one covers every request, also the built app that main.ts adds after the API (client.ts); the stricter ones
  // count only their routes, on top. A 429 is in the request's language like the other errors.
  // (Before the request's own EntityManager exists, ormContext below: so the 429 reads the person's language on a fork
  // of its own.)
  const limits = rateLimitOptions(
    options.rateLimit ?? {},
    async (req, minutes, name) => {
      const em = orm.em.fork()
      const userId = await userOf(req, em)
      const text = () => (name === 'signIn' || name === 'signInName' ? t().auth.tooManySignIns(minutes) : t().tooManyRequests(minutes))
      return withLocale(await localeOf(userId ? asUser(em, userId) : em, req), text)
    },
    // After signing in each person counts on their own; failed sign-ins per address and per username tried (the
    // routes of a signed-in person count per person: reauthLimits below).
    {
      person: (req) => personIdOf(req),
      signInName: (req) => {
        const username = (req.body as { username?: unknown } | undefined)?.username
        // (At most 65 characters of it: a name is 64 at most, a longer one is nobody's and needs no count of its own.)
        return typeof username === 'string' ? `name:${normalUsername(username).slice(0, 65)}` : `person:${personIdOf(req) ?? ''}`
      },
    },
  )
  app.use(rateLimit(limits.general))
  // A route's own limit doesn't count a request with a token that tokenScope will refuse (a refused token, a read
  // token's change, a route a token may not reach: auth/api-tokens.ts): else a token's requests that do nothing would
  // use up its person's count, and lock their own browser out of export or the lookups. (general counts every request.)
  const ofRoute = (group: Partial<RateLimitGroup>) => rateLimit({ ...group, skip: async (req, res) => (await group.skip?.(req, res)) || tokenRefuses(req) })
  app.post('/api/import/ont', ofRoute(limits.ontImport))
  app.post('/api/foods/import', ofRoute(limits.foodImport))
  app.get(/^\/api\/export/i, ofRoute(limits.export)) // i: Express matches the export routes regardless of case too
  const live = ofRoute(limits.live)
  app.get(['/api/foods/barcode/:code', '/api/foods/search-other', '/api/foods/ref/:id'], live)
  app.post('/api/reminders/test', live)
  // (Sign-in's own: on its routes, after the body is read, auth/auth.routes.ts.)
  // (A passkey's sign-in has no username: it counts per address only, with the same count as passwords.)
  // On the routes of a signed-in person (res.locals.onlyWrongPassword) only a wrong password counts
  // (res.locals.wrongPassword, set where one is refused): a 403 reauth, a 400, a 401 person or a passkey being added
  // that fails is no guess, and must not spend the household's failed sign-ins at the address.
  const countsOnlyWrongPassword = (_req: Request, res: Response) => (res.locals.onlyWrongPassword ? res.locals.wrongPassword !== true : res.statusCode < 400)
  const onlyWrongPassword = (_req: Request, res: Response, next: NextFunction) => {
    res.locals.onlyWrongPassword = true
    next()
  }
  const signInLimit = rateLimit({ ...limits.signIn, requestWasSuccessful: countsOnlyWrongPassword })
  // A device the person of the username signed in on before is not counted per username, nor refused by it
  // (auth/known-devices.ts): failed sign-ins for a name don't lock its person out of their own devices.
  const nameSkip = limits.signInName.skip
  const signInName = rateLimit({ ...limits.signInName, skip: async (req, res) => (await nameSkip?.(req, res)) || knownDevice(orm.em.fork(), req) })
  signIn.passwordLimits = [signInLimit, signInName]
  // (A signed-in person's password: counted per person, whatever username a body names. On an admin's link routes
  // only a wrong password counts (res.locals.wrongPassword: people.ts), there per person only: an admin's 404 or 409
  // is no guess, and the household's failed sign-ins at the address don't block the admin's links.)
  const signInPerson = rateLimit({
    ...limits.signInName,
    identifier: 'signInPerson',
    keyGenerator: (req) => `person:${personIdOf(req) ?? ''}`,
    requestWasSuccessful: countsOnlyWrongPassword,
  })
  signIn.reauthLimits = [onlyWrongPassword, signInLimit, signInPerson]
  signIn.linkLimits = [onlyWrongPassword, signInPerson]
  signIn.addressLimits = [signInLimit]

  // A change (not GET, HEAD, OPTIONS) is JSON or says X-Pumpernickel: 1, and comes from this server's pages, not
  // another site's (auth/csrf.ts); with or without a login.
  app.use(csrfGuard(auth, signIn.log))
  app.use(express.json())
  // Each request its own EntityManager, the person's it is for (request-em.ts); after express.json, whose callback
  // would leave its context.
  app.use(ormContext(orm, userOf))
  app.use(localeMiddleware()) // the request's language & format for its messages (request-locale.ts)
  // A request with an API token reaches only the routes of its allowlist, the public ones and the healthcheck neither
  // (auth/api-tokens.ts): before every /api route; a refused token is answered here too, as requirePerson answers it.
  if (auth.mode === 'accounts') app.use('/api', tokenScope)

  // The Docker healthcheck asks only for a 200; More → About shows the version (server/platform/version.ts).
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, version: appVersion() })
  })
  // Signing in (auth/auth.routes.ts), for anyone; every other /api route only for a signed-in person (401 otherwise).
  registerSignInRoutes(app, signIn)
  registerOidcRoutes(app, signIn, signIn.oidc)
  registerPasskeyFlowRoutes(app, signIn)
  registerSwitchRoutes(app, signIn) // the account switcher: works while nobody is active on the device
  app.use('/api', requirePerson)
  registerApiTokenRoutes(app, signIn) // (before idempotency: a new token is shown once, never kept to be answered again)
  registerAccountRoutes(app, signIn)
  registerIdentityRoutes(app, signIn, signIn.oidc)
  registerPasskeyRoutes(app, signIn)
  registerPinRoutes(app, signIn) // (before idempotency: a PIN is kept nowhere but as its hash)
  registerPeopleRoutes(app, signIn) // the admin's management of people: /api/admin, admins only
  app.use(idempotency()) // replayed offline writes are answered from the table instead of run twice (per person)

  registerExportRoutes(app)
  registerExerciseRoutes(app)
  registerPlanRoutes(app)
  registerLogRoutes(app)
  registerRecordRoutes(app)
  registerSettingRoutes(app)
  registerBandRoutes(app)
  registerBodyRoutes(app)
  registerActivityRoutes(app)
  registerEnergyRoutes(app)
  // The food country: stored in the app, else FOOD_COUNTRY (foods.envCountry), else Germany; asked per request.
  const countryDefault = envFoodCountry(foods.envCountry)
  registerFoodCountryRoutes(app, countryDefault)
  const country = async () => (await currentFoodCountry(requestEm(), countryDefault)).country
  const { refFood, foodsStatus } = registerFoodRoutes(app, { yours: yourFoodsHook(), country, ...foods })
  registerFoodImportRoutes(app, foods.importRunner, country)
  registerDiaryRoutes(app, { refFood })
  registerRecipeRoutes(app, { refFood })
  registerComboRoutes(app, { refFood })
  registerAdaptiveRoutes(app)
  registerNutritionHistoryRoutes(app)
  registerOntImportRoutes(app)
  registerWaistRoutes(app)
  registerSupplementRoutes(app, { trainingDates })
  registerReminderRoutes(app, { fetch: foods.fetch })
  registerSetupRoutes(app, { foodsStatus })
  registerAppSettingsRoutes(app, { languageChanged: options.languageChanged })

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
