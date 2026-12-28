// The app without a server: the features' own routes (server/features.ts) answered in the browser, on the ORM it is
// given. The counterpart of server/app.ts with AUTH=none: one person, who is always the one asking. It knows nothing of
// the browser (worker.ts brings it there), so the tests run it as it is, beside the server (same.test.ts).
import { RequestContext } from '@mikro-orm/core'
import { me } from '../server/auth/me.ts'
import { requirePerson } from '../server/auth/guards.ts'
import { completePastDays } from '../server/diary/diary.ts'
import { registerFeatures } from '../server/features.ts'
import { currentFoodCountry, envFoodCountry, foodCountryKey } from '../server/food-data/country.ts'
import type { FoodOptions } from '../server/food-data/foods.routes.ts'
import { answerErrors, noSuchApiRoute } from '../server/platform/errors.ts'
import { idempotency, pruneIdempotencyKeys } from '../server/platform/idempotency.ts'
import type { Orm } from '../server/platform/orm.ts'
import { asUser, userEm, userOf } from '../server/platform/owner.ts'
import { requestEm } from '../server/platform/request-em.ts'
import { firstUserId } from '../server/platform/users.ts'
import { getInstanceSetting, setInstanceSetting } from '../server/settings/index.ts'
import { localeOf, withLocale } from '../server/settings/request-locale.ts'
import { jsonBody } from './body.ts'
import type { FoodPacks } from './foods/packs.ts'
import { registerFoodPackRoutes } from './foods/routes.ts'
import { createRouter } from './router.ts'
import { transactions } from './transaction.ts'
import { Turns } from './turns.ts'

export type StandaloneOptions = {
  /** What More → About shows (GET /api/health). */
  version: string
  /** The reference foods, as the server's foods.db (server/food-data/store.ts); without it there are none. */
  foods?: FoodOptions['store']
  /** What fetches them (foods/packs.ts), and is then where they come from. */
  foodPacks?: FoodPacks
  /** The food country to begin with, a code: stored at the start while none is. */
  suggestedCountry?: string
  /** Asks Open Food Facts; default the browser's. */
  fetch?: typeof fetch
  /** Hears a fault (server/platform/errors.ts); default console.error. */
  log?: (message: string) => void
}

/** For a request that came after the database was let go of: it was not run. */
export class ClosedError extends Error {
  override name = 'ClosedError'
  constructor() {
    super('The database was closed here.')
  }
}

export function standaloneApp(orm: Orm, { version, foodPacks, foods = foodPacks, suggestedCountry, fetch: ask = fetch, log }: StandaloneOptions) {
  const turns = new Turns()
  const { changing, apart } = transactions(orm)
  let closed = false
  /** Runs work in its turn, unless the database was let go of by then. */
  const inTurn = <T>(work: () => Promise<T>) =>
    turns.run(async () => {
      if (closed) throw new ClosedError()
      const done = await work()
      // Let go of while this asked Open Food Facts (askOutside): the rest of it ran on nothing.
      if (closed) throw new ClosedError()
      return done
    })

  /** ask, with the other requests answered meanwhile. The whole answer is waited for, and no header a browser won't send. */
  const askOutside = (url: string | URL | Request, init: RequestInit = {}) =>
    apart(() =>
      turns.outside(async () => {
        const headers = new Headers(init.headers)
        headers.delete('User-Agent')
        const response = await ask(url, { ...init, headers })
        return new Response(await response.arrayBuffer(), { status: response.status, headers: response.headers })
      }),
    )

  const router = createRouter({
    onError: answerErrors({ log, tables: orm.getMetadata(), onDevice: true }),
    noRoute: noSuchApiRoute,
    // Its own EntityManager, the person's, and the language of its messages (as ormContext and localeMiddleware do it).
    around: (req, go) =>
      RequestContext.create(orm.em, async () => {
        const em = requestEm()
        asUser(em, await firstUserId(em))
        return withLocale(await localeOf(em, req), () => (req.method === 'GET' ? go() : changing(em, req.get('Idempotency-Key'), go)))
      }),
  })
  const { app } = router
  app.use(jsonBody)
  app.get('/api/health', (_req, res) => void res.json({ ok: true, version }))
  app.use('/api', requirePerson)
  app.get('/api/me', async (_req, res) => {
    const em = requestEm()
    res.json(await me(em, userOf(em), { mode: 'none' }))
  })
  app.use(idempotency())
  const { country } = registerFeatures(app, { foods: { store: foods, fetch: askOutside } })
  if (foodPacks) registerFoodPackRoutes(app, foodPacks, country)

  return {
    /** Answers a request to the API, once those before it are answered. */
    answer: (request: Parameters<typeof router.handle>[0]) => inTurn(() => router.handle(request)),
    /** The routes there are (same.test.ts sends a request to each). */
    routes: router.routes,
    /** Runs work on the database between two requests (a copy of the file, a change of it). */
    between: <T>(work: () => Promise<T>) => inTurn(work),
    /** Lets go of the database with release, once what came before is done; whatever comes after fails with a ClosedError. */
    close: (release: () => Promise<void>) =>
      turns.run(async () => {
        if (closed) return
        closed = true
        await release()
      }),
    /**
     * What the server does by itself: past days with entries count as complete, the foods come. Old idempotency keys
     * are forgetKeys'.
     */
    housekeeping: () =>
      inTurn(async () => {
        const em = orm.em.fork()
        if (suggestedCountry && !(await getInstanceSetting(em, foodCountryKey))) await setInstanceSetting(em, foodCountryKey, suggestedCountry)
        await foodPacks?.follow((await currentFoodCountry(em, envFoodCountry(undefined))).country)
        await completePastDays(userEm(orm, await firstUserId(orm.em.fork())))
      }),
    /**
     * Forgets the idempotency keys older than a week, as the server does, but never those in except: of the changes a
     * page still has a note of (unanswered.ts), which only their keys say to be made already, however old they are.
     */
    forgetKeys: (except: string[]) => inTurn(() => pruneIdempotencyKeys(orm, new Date(), except)),
  }
}

export type StandaloneApp = ReturnType<typeof standaloneApp>
