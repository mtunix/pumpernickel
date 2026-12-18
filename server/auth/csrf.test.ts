// Changes from other sites (csrf.ts): refused with and without a login.
import request from 'supertest'
import { createApp, type AppOptions } from '../app.ts'
import { appWithoutLogin, signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { firstUserId } from '../platform/users.ts'
import { authSettings } from './settings.ts'

const needsJson = { error: 'A change needs Content-Type: application/json or the header X-Pumpernickel: 1.' }
const otherSite = { error: 'This change comes from another site (its Origin) and is refused.' }

async function signedIn(options: AppOptions = {}) {
  const { orm } = await testDatabase()
  const logged: string[] = []
  const app = createApp(orm, {}, { log: (line) => logged.push(line), ...options })
  const cookie = await signedInCookie(orm, await firstUserId(orm.em.fork()))
  /** A weigh-in sent to the server at host (Host header), with the cookie. */
  const put = (host = 'pumpernickel.test') => request(app).put('/api/weights/2026-12-01').set('Host', host).set('Cookie', cookie)
  return { app, cookie, put, logged }
}

test('a change that is not JSON and lacks X-Pumpernickel is refused: a form, text, multipart, nothing at all', async () => {
  const { app, cookie, put } = await signedIn()
  await put().type('form').send('kg=80').expect(403, needsJson)
  await put().set('Content-Type', 'text/plain').send('{"kg":80}').expect(403, needsJson)
  await put().set('Content-Type', 'multipart/form-data; boundary=x').send('--x--').expect(403, needsJson)
  await request(app).delete('/api/weights/2026-12-01').set('Cookie', cookie).expect(403, needsJson)
  await request(app).post('/api/setup/starter').set('Cookie', cookie).expect(403, needsJson)
  await put().set('X-Pumpernickel', 'yes').set('Content-Type', 'text/plain').send('x').expect(403, needsJson)
  // JSON (also with a charset), or the header: fine.
  await put().send({ kg: 80 }).expect(200)
  await put().set('Content-Type', 'application/json; charset=utf-8').send('{"kg":81}').expect(200)
  await request(app).delete('/api/weights/2026-12-01').set('Cookie', cookie).set('X-Pumpernickel', '1').expect(204)
  // Reads are not changes.
  await request(app).get('/api/weight/2026-12-01').set('Cookie', cookie).set('Origin', 'https://evil.example').expect(200)
})

test("an Origin that isn't this server's is refused, also for JSON; this server's is fine; the first refusal per Origin is logged", async () => {
  const { put, logged } = await signedIn()
  await put().set('Origin', 'https://evil.example').send({ kg: 80 }).expect(403, otherSite)
  await put().set('Origin', 'https://evil.example').send({ kg: 80 }).expect(403, otherSite)
  await put().set('Origin', 'null').send({ kg: 80 }).expect(403, otherSite)
  await put().set('Origin', 'http://pumpernickel.test.evil.example').send({ kg: 80 }).expect(403, otherSite)
  await put().set('Origin', 'http://pumpernickel.test:8080').send({ kg: 80 }).expect(403, otherSite) // another port
  await put().set('Origin', 'http://pumpernickel.test/path').send({ kg: 80 }).expect(403, otherSite)
  expect(logged).toHaveLength(5)
  expect(logged[0]).toBe(
    'Refused a change sent from "https://evil.example" to http://pumpernickel.test: another site, or this server is opened at an ' +
      'address it does not know: set PUBLIC_URL to it, or TRUST_PROXY for the proxy in front.',
  )
  await put().set('Origin', 'http://pumpernickel.test').send({ kg: 80 }).expect(200)
  await put().set('Origin', 'http://Pumpernickel.TEST').send({ kg: 80 }).expect(200)
  await put('pumpernickel.test:3000').set('Origin', 'http://pumpernickel.test:3000').send({ kg: 80 }).expect(200)
  await put('pumpernickel.test:80').set('Origin', 'http://pumpernickel.test').send({ kg: 80 }).expect(200) // the default port
  await put().send({ kg: 80 }).expect(200) // no Origin (not every client sends one): the content type decides
})

test('behind a proxy: its forwarded host and scheme when TRUST_PROXY believes it; an https page is taken where the server sees http', async () => {
  const trusted = await signedIn({ trustProxy: 1 })
  const forwarded = () => trusted.put('127.0.0.1:3000').set('X-Forwarded-Host', 'pumpernickel.example.com').set('X-Forwarded-Proto', 'https')
  await forwarded().set('Origin', 'https://pumpernickel.example.com').send({ kg: 80 }).expect(200)
  await forwarded().set('Origin', 'http://pumpernickel.example.com').send({ kg: 80 }).expect(403, otherSite) // http page, https server
  await forwarded().set('Origin', 'https://127.0.0.1:3000').send({ kg: 80 }).expect(403, otherSite)
  // Not believed without TRUST_PROXY: the request's own Host counts.
  const untrusted = await signedIn()
  await untrusted.put('127.0.0.1:3000').set('X-Forwarded-Host', 'evil.example').set('Origin', 'https://evil.example').send({ kg: 80 }).expect(403, otherSite)
  // A proxy ending TLS in front, TRUST_PROXY not set, the Host passed on: the https page is this server's.
  await untrusted.put('pumpernickel.example.com').set('Origin', 'https://pumpernickel.example.com').send({ kg: 80 }).expect(200)
})

test('PUBLIC_URL: its origin is this server too (a proxy that changes the Host)', async () => {
  const { put } = await signedIn({ auth: authSettings({ PUBLIC_URL: 'https://pumpernickel.example.com' }) })
  await put('127.0.0.1:3000').set('Origin', 'https://pumpernickel.example.com').send({ kg: 80 }).expect(200)
  await put('127.0.0.1:3000').set('Origin', 'http://pumpernickel.example.com').send({ kg: 80 }).expect(403, otherSite)
})

test('signing in from another site is refused as well (no one is signed in by someone else’s page)', async () => {
  const { app } = await signedIn()
  await request(app).post('/api/auth/login').type('form').send('username=admin&password=whatever12').expect(403, needsJson)
  await request(app)
    .post('/api/auth/login')
    .set('Host', 'pumpernickel.test')
    .set('Origin', 'https://evil.example')
    .send({ username: 'admin', password: 'x' })
    .expect(403, otherSite)
})

test('AUTH=none: the same rules (an open server is reachable by every page its users open)', async () => {
  const app = appWithoutLogin((await testDatabase()).orm)
  await request(app).put('/api/weights/2026-12-01').type('form').send('kg=80').expect(403, needsJson)
  await request(app).post('/api/setup/starter').expect(403, needsJson)
  await request(app)
    .put('/api/weights/2026-12-01')
    .set('Host', 'pumpernickel.test')
    .set('Origin', 'https://evil.example')
    .send({ kg: 80 })
    .expect(403, otherSite)
  await request(app).put('/api/weights/2026-12-01').send({ kg: 80 }).expect(200)
})
