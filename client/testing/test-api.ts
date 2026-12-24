import express, { type Express } from 'express'
import request from 'supertest'
import { createApp, type AppOptions } from '../../server/app.ts'
import { createInvite, createLink } from '../../server/auth/links.ts'
import { hashPassword } from '../../server/auth/passwords.ts'
import { authSettings } from '../../server/auth/settings.ts'
import { Session } from '../../server/auth/entities.ts'
import { createUser, firstUserId, User } from '../../server/platform/users.ts'
import type { FoodOptions } from '../../server/food-data/foods.routes.ts'
import { appWithoutLogin, newSqliteDatabase } from '../../server/testing/test-databases.ts'
import { showDataOf } from '../offline/person-data.ts'
import type { Me } from '../common/person.ts'
import { track } from './test-requests.ts'

// Live Open Food Facts calls must not reach the stubbed fetch below (or the internet).
const offline = (async () => {
  throw new Error('no network in tests')
}) as typeof fetch

/**
 * Lets the components under test talk to the real API (with an empty in-memory database)
 * by routing fetch() to it. Returns a supertest agent to fill the database.
 * foods: e.g. { dbPath } of a test foods.db, or a fake fetch for the live OFF calls. options: e.g. lower rate limits
 * (the real ones apply by default; the page tests stay well below them). orm: the database, for a test that stores
 * what the API refuses by now.
 */
export function startTestApi(foods: FoodOptions = {}, options: AppOptions = {}, orm = newSqliteDatabase()) {
  const app = appWithoutLogin(orm, { fetch: offline, ...foods }, options)
  routeFetchTo(app)
  return request(app)
}

/** The real fetch: for the test's own OIDC provider on this machine (server/auth/fake-oidc.ts), which the server asks. */
const machineFetch = globalThis.fetch

/**
 * fetch() of the client answered by app. With cookies, the cookies it sets are kept and sent as a browser does (the
 * device cookie of signing in; only name=value, the server's own tests check the rest). Requests to 127.0.0.1 (a test's
 * OIDC provider, asked by the server) go there; nothing else leaves.
 */
function routeFetchTo(app: Express, cookies?: Map<string, string>) {
  vi.stubGlobal('fetch', (url: string | URL, init: RequestInit = {}) =>
    String(url).startsWith('http://127.0.0.1:')
      ? machineFetch(url, init)
      : track(
          (async () => {
            const method = (init.method ?? 'GET').toLowerCase() as 'get' | 'post' | 'put' | 'delete'
            // JSON as a string, uploads (a File/Blob, e.g. the ONT zip) as bytes with their own Content-Type.
            const binary = init.body instanceof Blob
            const headers = new Headers(init.headers)
            if (!headers.has('Content-Type')) headers.set('Content-Type', binary ? 'application/octet-stream' : 'application/json')
            const body = binary ? Buffer.from(await (init.body as Blob).arrayBuffer()) : (init.body as string)
            if (cookies?.size) headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '))
            const response = await request(app)[method](String(url)).set(Object.fromEntries(headers)).send(body)
            for (const cookie of ([] as string[]).concat(response.headers['set-cookie'] ?? [])) {
              const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/) ?? []
              if (!cookies || !name) continue
              if (value && !/Max-Age=0/i.test(cookie)) cookies.set(name, value)
              else cookies.delete(name)
            }
            // The headers the client reads: the body's type, and the rate limit's (offline/http.ts, retryAfterOf); for
            // tests, where a redirect goes (the OIDC callback's).
            const answerHeaders = Object.fromEntries(
              ['content-type', 'retry-after', 'ratelimit', 'ratelimit-policy', 'location'].flatMap((name) =>
                response.headers[name] === undefined ? [] : [[name, String(response.headers[name])]],
              ),
            )
            return new Response(response.status === 204 ? null : response.text, { status: response.status, headers: answerHeaders })
          })(),
        ),
  )
}

/**
 * The test API with signing in (AUTH=accounts; rate limits off unless options say): the client's requests keep the device cookie as a
 * browser does. people: username → password; the first becomes the admin the migrations made (with the data), the
 * others members ({} : the admin has no password yet, as before the setup). Returns the API to fill the database (as
 * nobody: add a cookie), its ORM, the ids by username, and what happens elsewhere: every session ending (expired,
 * signed out on another device), the admin's setup link, a sign-in link from the command line, an admin's invite and
 * reset link.
 */
export async function startAccountsTestApi(people: Record<string, string> = {}, options: AppOptions = {}, foods: FoodOptions = {}) {
  const orm = newSqliteDatabase()
  const app = createApp(orm, { fetch: offline, ...foods }, { rateLimit: { scale: 0 }, log: () => {}, ...options })
  routeFetchTo(app, new Map())
  const em = () => orm.em.fork()
  const ids: Record<string, string> = {}
  for (const [i, [username, password]] of Object.entries(people).entries()) {
    const id = i === 0 ? await firstUserId(em()) : await createUser(em(), { username, displayName: username, role: 'member' })
    await em().nativeUpdate(User, { id }, { username, displayName: username[0].toUpperCase() + username.slice(1), passwordHash: await hashPassword(password) })
    ids[username] = id
  }
  return {
    api: request(app),
    orm,
    ids,
    endSessions: () => em().nativeDelete(Session, {}),
    setupLink: async () => createLink(em(), 'setup', await firstUserId(em())),
    signInLink: (username: string) => createLink(em(), 'login', ids[username]),
    invite: async (role: 'admin' | 'member' = 'member') => (await createInvite(em(), { role, note: null, createdBy: await firstUserId(em()) })).token,
    resetLink: (username: string) => createLink(em(), 'reset', ids[username]),
  }
}

/**
 * The test API behind a sign-in proxy (AUTH=header, Remote-User; the admins: ann): each request of the client gets the
 * header of whoever proxy.user is (none: the proxy names nobody), as an auth proxy in front adds it. Returns the API (to
 * fill the database: add the header), its ORM, and proxy.
 */
export function startHeaderTestApi() {
  const orm = newSqliteDatabase()
  const auth = authSettings({ AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1, ::1', AUTH_ADMINS: 'ann' })
  const app = createApp(orm, { fetch: offline }, { auth, rateLimit: { scale: 0 }, log: () => {} })
  const proxy: { user?: string } = { user: 'ann' }
  const front = express()
  front.use((req, _res, next) => {
    delete req.headers['remote-user']
    if (proxy.user) req.headers['remote-user'] = proxy.user
    next()
  })
  front.use(app)
  routeFetchTo(front)
  return { api: request(app), orm, proxy }
}

/**
 * The test API's person (AUTH=none: the first) shown as the app shows a signed-in person (offline/person-data.ts): their
 * own database, preferences and keys in localStorage, and every request says it is theirs (X-Pumpernickel-Person).
 * test-setup.ts makes it nobody again after each test.
 */
export async function showTestPerson(api: ReturnType<typeof startTestApi>) {
  const me = (await api.get('/api/me')).body as Me
  await showDataOf(me)
  return me
}
