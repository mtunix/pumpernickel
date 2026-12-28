import express from 'express'
import { rateLimit, type Options as RateLimitGroup } from 'express-rate-limit'
import { registerActivityRoutes } from './activities/activities.routes.ts'
import { registerAdaptiveRoutes } from './energy/adaptive.routes.ts'
import { registerBodyRoutes } from './body/body.routes.ts'
import { registerComboRoutes } from './diary/combos.routes.ts'
import { registerDiaryRoutes } from './diary/diary.routes.ts'
import { yourFoodsHook } from './diary/your-foods.ts'
import { registerRecipeRoutes } from './diary/recipes.routes.ts'
import { registerEnergyRoutes } from './energy/energy.routes.ts'
import { startUser } from './start.ts'
import { registerExportRoutes } from './export/export.routes.ts'
import { currentFoodCountry, envFoodCountry } from './food-data/country.ts'
import { registerFoodCountryRoutes } from './food-data/country.routes.ts'
import { registerFoodImportRoutes } from './food-data/import-runner.routes.ts'
import { registerFoodRoutes, type FoodOptions } from './food-data/foods.routes.ts'
import { openFoodsStore } from './food-data/store.ts'
import { registerOntImportRoutes } from './import-ont/import.routes.ts'
import { registerNutritionHistoryRoutes } from './energy/nutrition-history.routes.ts'
import type { Orm } from './platform/orm.ts'
import { answerErrors } from './platform/errors.ts'
import { jsonBody } from './platform/json-body.ts'
import { idempotency } from './platform/idempotency.ts'
import { withSecurityHeaders } from './platform/headers.ts'
import { registerReminderRoutes } from './reminders/reminders.routes.ts'
import { firstUserOfRequest, ormContext, requestEm, type UserOfRequest } from './platform/request-em.ts'
import { requirePerson } from './auth/guards.ts'
import { asUser } from './platform/owner.ts'
import { normalUsername } from './platform/users.ts'
import { registerPeopleRoutes } from './auth/people.ts'
import type { SignInOptions } from './auth/answers.ts'
import { registerAccountRoutes, registerSignInRoutes } from './auth/auth.routes.ts'
import { csrfGuard } from './auth/csrf.ts'
import { headerSignIn } from './auth/header.ts'
import { oidcProvider, registerIdentityRoutes, registerOidcRoutes } from './auth/oidc.ts'
import { registerPasskeyFlowRoutes, registerPasskeyRoutes } from './auth/passkeys.ts'
import { registerPinRoutes, registerSwitchRoutes } from './auth/switch.ts'
import { personIdOf } from './auth/request-auth.ts'
import { deviceSessions } from './auth/sessions.ts'
import { apiTokens, registerApiTokenRoutes, tokenRefuses, tokenScope } from './auth/api-tokens.ts'
import { signInLimits } from './auth/limits.ts'
import { authSettings, type AuthSettings } from './auth/settings.ts'
import { rateLimitOptions, type RateLimitSettings, type TrustProxy } from './platform/rate-limit.ts'
import { localeMiddleware, localeOf, withLocale } from './settings/request-locale.ts'
import { registerAppSettingsRoutes, type SettingsOptions } from './settings/settings.routes.ts'
import { registerSetupRoutes } from './setup/setup.routes.ts'
import { registerSupplementRoutes } from './supplements/supplements.routes.ts'
import { registerBandRoutes } from './training/bands.routes.ts'
import { registerGymRoutes } from './training/gyms.routes.ts'
import { registerExerciseRoutes } from './training/exercises.routes.ts'
import { registerLogRoutes } from './training/log.routes.ts'
import { trainingDates } from './training/index.ts'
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
    // routes of a signed-in person count per person: reauthLimits, auth/limits.ts).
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
  // (Sign-in's own are on its routes, after the body is read: auth/limits.ts.)
  const signInRoutes: SignInOptions = { ...signIn, ...signInLimits(limits, orm) }

  // A change (not GET, HEAD, OPTIONS) is JSON or says X-Pumpernickel: 1, and comes from this server's pages, not
  // another site's (auth/csrf.ts); with or without a login.
  app.use(csrfGuard(auth, signIn.log))
  app.use('/api', jsonBody()) // (platform/json-body.ts)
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
  registerSignInRoutes(app, signInRoutes)
  registerOidcRoutes(app, signInRoutes, signIn.oidc)
  registerPasskeyFlowRoutes(app, signInRoutes)
  registerSwitchRoutes(app, signInRoutes) // the account switcher: works while nobody is active on the device
  app.use('/api', requirePerson)
  registerApiTokenRoutes(app, signInRoutes) // (before idempotency: a new token is shown once, never kept to be answered again)
  registerAccountRoutes(app, signInRoutes)
  registerIdentityRoutes(app, signInRoutes, signIn.oidc)
  registerPasskeyRoutes(app, signInRoutes)
  registerPinRoutes(app, signInRoutes) // (before idempotency: a PIN is kept nowhere but as its hash)
  registerPeopleRoutes(app, signInRoutes) // the admin's management of people: /api/admin, admins only
  app.use(idempotency()) // replayed offline writes are answered from the table instead of run twice (per person)

  registerExportRoutes(app)
  registerExerciseRoutes(app)
  registerPlanRoutes(app)
  registerLogRoutes(app)
  registerRecordRoutes(app)
  registerSettingRoutes(app)
  registerBandRoutes(app)
  registerGymRoutes(app)
  registerBodyRoutes(app)
  registerActivityRoutes(app)
  registerEnergyRoutes(app)
  // The food country: stored in the app, else FOOD_COUNTRY (foods.envCountry), else Germany; asked per request.
  const countryDefault = envFoodCountry(foods.envCountry)
  registerFoodCountryRoutes(app, countryDefault)
  const country = async () => (await currentFoodCountry(requestEm(), countryDefault)).country
  const { refFood, foodsStatus } = registerFoodRoutes(app, { yours: yourFoodsHook(), country, store: openFoodsStore(foods.dbPath), ...foods })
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

  app.use(answerErrors({ log: options.log, tables: orm.getMetadata() })) // what a route didn't answer itself (platform/errors.ts)

  return app
}
