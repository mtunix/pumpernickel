// Rate limits and signing in (rate-limit.ts): failed sign-ins per address and per username, with the real numbers;
// after signing in (or with an API token), the general limits count per person; a token's refused requests not in the
// stricter groups.
import request from 'supertest'
import { createApp, type AppOptions } from '../app.ts'
import { rateLimitRules } from '../platform/rate-limit.ts'
import { longTest, signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { makeApiToken } from './api-tokens.ts'
import { hashPassword } from './passwords.ts'
import { authSettings } from './settings.ts'

// Every try is a password checked (~80 ms of scrypt on a laptop, several times that on a Raspberry Pi).
vi.setConfig({ testTimeout: longTest(60_000) })

const password = 'right password 123'
let stored: string
beforeAll(async () => {
  stored = await hashPassword(password)
})

const tooMany = { error: 'Too many failed sign-ins. Try again in 15 minutes.' }
const wrong = { error: 'Wrong username or password.' }

/** Ann (admin) and Bea, with `password`, behind one trusted proxy: X-Forwarded-For is the client's address. */
async function setUp(options: AppOptions = {}) {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', passwordHash: stored })
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: stored })
  const app = createApp(orm, {}, { trustProxy: 1, ...options })
  const signIn = (from: string, username: string, secret = 'wrong password') =>
    request(app).post('/api/auth/login').set('X-Forwarded-For', from).send({ username, password: secret })
  return { orm, app, ann, bea, signIn }
}

test('10 failed sign-ins from one address in 15 minutes, whatever the names: the 11th try is refused, a right one too', async () => {
  expect(rateLimitRules.signIn).toEqual({ limit: 10, windowMs: 15 * 60_000 })
  const { signIn } = await setUp()
  for (let i = 0; i < 10; i++) await signIn('10.0.0.1', `name${i}`).expect(401, wrong)
  const refused = await signIn('10.0.0.1', 'ann', password).expect(429, tooMany)
  expect(Number(refused.headers['retry-after'])).toBeGreaterThan(14 * 60)
  await signIn('10.0.0.2', 'ann', password).expect(200) // another address
})

test('10 failed sign-ins for one name, from any addresses: the 11th is refused, for a name nobody has alike', async () => {
  expect(rateLimitRules.signInName).toEqual({ limit: 10, windowMs: 15 * 60_000 })
  const { signIn } = await setUp()
  const answers: Record<string, unknown[]> = { bea: [], zoe: [] }
  for (const [n, name] of ['bea', 'zoe'].entries()) {
    for (let i = 0; i < 10; i++) {
      const answer = await signIn(`10.1.${n}.${i}`, i % 2 ? name.toUpperCase() : ` ${name}`).expect(401)
      answers[name].push([answer.body, answer.headers.ratelimit?.replace(/t=\d+/g, 't=?')]) // (seconds left: timing)
    }
    const last = await signIn(`10.2.${n}.1`, name, password).expect(429, tooMany)
    answers[name].push([last.body, last.headers.ratelimit?.replace(/t=\d+/g, 't=?')])
  }
  expect(answers.zoe).toEqual(answers.bea) // the same answers and counts: they don't tell whether the name is someone's
  await signIn('10.2.0.1', 'ann', password).expect(200) // the address and other names are fine
})

test("a device the person signed in on before is not locked out by failed sign-ins for their name; others are, and the address's limit holds", async () => {
  const { signIn } = await setUp()
  /** The known-device cookie a right sign-in sets (from: the device's address; known: its cookie before, if any). */
  const knownAfter = async (from: string, username: string, known?: string) => {
    const call = signIn(from, username, password)
    const answer = await (known ? call.set('Cookie', known) : call).expect(200)
    const header = ([] as string[]).concat(answer.headers['set-cookie'] ?? []).find((value) => value.startsWith('pn_known='))!
    return { pair: header.split(';')[0], header }
  }
  const phone = await knownAfter('10.5.0.1', 'bea')
  expect(phone.header).toMatch(/^pn_known=[\w-]{43}; Path=\/api\/auth\/login; Max-Age=31536000; HttpOnly; SameSite=Strict$/)
  // Someone tries Bea's and Ann's names from many addresses: 10 failures each lock both names.
  for (const name of ['bea', 'ann']) for (let i = 0; i < 10; i++) await signIn(`10.6.${name.length}.${i}`, name).expect(401)
  await signIn('10.6.9.1', 'bea', password).expect(429, tooMany)
  // Bea's phone: neither blocked nor counted by her name's limit (wrong passwords from it stay 401s)...
  for (let i = 0; i < 12; i++) await signIn(`10.7.0.${i}`, 'bea').set('Cookie', phone.pair).expect(401, wrong)
  const again = await knownAfter('10.7.1.1', ' BEA', phone.pair)
  expect(again.pair).not.toBe(phone.pair) // (a new token at every sign-in: one the client chose is never kept)
  await signIn('10.7.1.2', 'bea').set('Cookie', phone.pair).expect(429, tooMany) // the old one is known no more
  // ...but it is not Ann's device: her name's limit holds there. Nor is a made-up cookie anyone's.
  await signIn('10.7.2.1', 'ann', password).set('Cookie', again.pair).expect(429, tooMany)
  await signIn('10.7.2.2', 'bea', password)
    .set('Cookie', `pn_known=${'a'.repeat(43)}`)
    .expect(429, tooMany)
  // The address's limit counts the known device too.
  for (let i = 0; i < 10; i++) await signIn('10.8.0.1', 'bea').set('Cookie', again.pair).expect(401)
  await signIn('10.8.0.1', 'bea', password).set('Cookie', again.pair).expect(429, tooMany)
})

test("a device known for one person stays known for them when another signs in on it (the new token is both's)", async () => {
  const { signIn } = await setUp()
  const cookieOf = (answer: request.Response) =>
    ([] as string[])
      .concat(answer.headers['set-cookie'] ?? [])
      .find((value) => value.startsWith('pn_known='))!
      .split(';')[0]
  const first = cookieOf(await signIn('10.9.0.1', 'ann', password).expect(200))
  const shared = cookieOf(await signIn('10.9.0.1', 'bea', password).set('Cookie', first).expect(200))
  for (let i = 0; i < 10; i++) await signIn(`10.9.1.${i}`, 'ann').expect(401)
  await signIn('10.9.2.1', 'ann', password).set('Cookie', shared).expect(200)
})

test('a try refused at the address counts for no name and no person: elsewhere they still have their tries', async () => {
  const { orm, app, bea, signIn } = await setUp()
  const cookie = await signedInCookie(orm, bea)
  const change = (from: string) =>
    request(app).post('/api/auth/password').set('Cookie', cookie).set('X-Forwarded-For', from).send({ current: 'not it at all', next: 'a new password' })
  for (let i = 0; i < 10; i++) await signIn('10.0.0.1', `name${i}`).expect(401, wrong)
  for (let i = 0; i < 10; i++) {
    await signIn('10.0.0.1', 'bea').expect(429, tooMany)
    await change('10.0.0.1').expect(429, tooMany)
  }
  await change('10.0.0.2').expect(403)
  await signIn('10.0.0.2', 'bea', password).expect(200)
})

test('a long name tried (nobody has one longer than 64 characters) counts by its first 65 characters', async () => {
  const { signIn } = await setUp()
  for (let i = 0; i < 10; i++) await signIn(`10.4.0.${i}`, 'x'.repeat(65) + i).expect(401)
  await signIn('10.4.1.1', 'x'.repeat(5000)).expect(429, tooMany)
  await signIn('10.4.1.1', 'x'.repeat(64)).expect(401)
})

test('a right password does not count; wrong ones before it still do', async () => {
  const { signIn } = await setUp()
  for (let i = 0; i < 9; i++) await signIn('10.0.0.1', 'bea').expect(401)
  for (let i = 0; i < 3; i++) await signIn('10.0.0.1', 'bea', password).expect(200)
  await signIn('10.0.0.1', 'bea').expect(401) // the 10th failure
  await signIn('10.0.0.1', 'bea', password).expect(429, tooMany)
})

test("a password change's wrong current password counts for the address and for the person", async () => {
  const { orm, app, bea } = await setUp()
  const cookie = await signedInCookie(orm, bea)
  const change = (from: string) =>
    request(app).post('/api/auth/password').set('Cookie', cookie).set('X-Forwarded-For', from).send({ current: 'not it at all', next: 'a new password' })
  for (let i = 0; i < 10; i++) await change(`10.3.0.${i}`).expect(403)
  await change('10.3.1.1').expect(429, tooMany)
  await request(app).post('/api/auth/login').set('X-Forwarded-For', '10.3.1.1').send({ username: 'bea', password }).expect(200) // (the name's own count)
})

test('on the routes of a signed-in person a username in the body picks no count of its own: their wrong passwords count per person, from any address', async () => {
  const { orm, app, bea } = await setUp({ auth: authSettings({ PUBLIC_URL: 'https://pn.example' }) })
  const cookie = await signedInCookie(orm, bea, new Date(Date.now() - 16 * 60_000)) // (adding a passkey asks the password then)
  const from = (address: string) => ({ 'X-Forwarded-For': address, Cookie: cookie })
  for (let i = 0; i < 10; i++)
    await request(app)
      .post('/api/auth/password')
      .set(from(`10.5.0.${i}`))
      .send({ current: 'not it at all', next: 'a new password', username: `name${i}` })
      .expect(403)
  await request(app)
    .post('/api/auth/password')
    .set(from('10.5.1.1'))
    .send({ current: 'not it at all', next: 'a new password', username: 'name10' })
    .expect(429, tooMany)
  // One count for the person on every such route: deleting the account and adding a passkey are refused at once now.
  await request(app).post('/api/me/delete').set(from('10.5.1.2')).send({ password: 'not it at all', username: 'name11' }).expect(429, tooMany)
  await request(app)
    .post('/api/auth/passkeys/start')
    .set(from('10.5.1.3'))
    .send({ intent: 'add', password: 'not it at all', username: 'name12' })
    .expect(429, tooMany)
  await request(app)
    .post('/api/me/tokens')
    .set(from('10.5.1.5'))
    .set('X-Pumpernickel-Person', bea)
    .send({ name: 'A script', scope: 'write', password: 'not it at all', username: 'name13' })
    .expect(429, tooMany)
  // A sign-in with her username has its own count.
  await request(app).post('/api/auth/login').set('X-Forwarded-For', '10.5.1.4').send({ username: 'bea', password }).expect(200)
})

test("an admin's reset link and invite: only a wrong password counts, per person; a 404, a 409 or a 400 counts nothing, and failed sign-ins at the address don't block them", async () => {
  const { orm, app, ann, bea, signIn } = await setUp()
  const old = await signedInCookie(orm, ann, new Date(Date.now() - 16 * 60_000))
  const post = (path: string, body: object, from = '10.0.0.1') =>
    request(app).post(path).set('Cookie', old).set('X-Pumpernickel-Person', ann).set('X-Forwarded-For', from).send(body)
  // Mistakes that are no guess: many, with the right password.
  for (let i = 0; i < 12; i++) {
    await post('/api/admin/users/00000000-0000-4000-8000-000000000000/reset-link', { password }).expect(404)
    await post('/api/admin/invites', { role: 'owner', password }).expect(400)
  }
  // The household's failed sign-ins at the same address: the admin's links still work.
  for (let i = 0; i < 10; i++) await signIn('10.0.0.1', `name${i}`).expect(401, wrong)
  await signIn('10.0.0.1', 'bea', password).expect(429, tooMany)
  await post(`/api/admin/users/${bea}/reset-link`, { password }).expect(200)
  // Wrong passwords count per person, from any address: the 11th is refused, a right one too.
  for (let i = 0; i < 10; i++) await post('/api/admin/invites', { role: 'member', password: 'wrong password' }, `10.0.1.${i}`).expect(403)
  await post('/api/admin/invites', { role: 'member', password }, '10.0.2.1').expect(429, tooMany)
})

test('on the routes of a signed-in person only a wrong password counts: a 403 reauth, a 400, a 401 person or a failed passkey add counts nothing, for the address or the person', async () => {
  const { orm, app, ann, bea, signIn } = await setUp({ auth: authSettings({ PUBLIC_URL: 'https://pn.example' }) })
  await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: null }) // (a passkey only: adding one later asks a new sign-in)
  const old = await signedInCookie(orm, bea, new Date(Date.now() - 16 * 60_000))
  const fresh = await signedInCookie(orm, ann)
  const from = (cookie: string, person: string) => ({ 'X-Forwarded-For': '10.6.0.1', Cookie: cookie, 'X-Pumpernickel-Person': person })
  for (let i = 0; i < 11; i++) {
    await request(app).post('/api/auth/passkeys/start').set(from(old, bea)).send({ intent: 'add' }).expect(403) // reauth
    await request(app).post('/api/me/tokens').set(from(old, bea)).send({ name: 'A script', scope: 'write' }).expect(403) // reauth
    await request(app).post('/api/me/tokens').set(from(fresh, ann)).send({ name: '', scope: 'write' }).expect(400)
    await request(app).post('/api/auth/password').set(from(fresh, ann)).send({ current: password, next: 'short' }).expect(400)
    await request(app).post('/api/auth/passkeys/start').set(from(fresh, ann)).set('X-Pumpernickel-Person', bea).send({ intent: 'add' }).expect(401) // person
    // An add whose answer is refused (a signed-in person's, no sign-in): its flow's cookie, then a broken answer.
    const begun = await request(app).post('/api/auth/passkeys/start').set(from(fresh, ann)).send({ intent: 'add' }).expect(200)
    const flow = ([] as string[])
      .concat(begun.headers['set-cookie'])
      .find((c) => c.startsWith('pn_passkey='))!
      .split(';')[0]
    await request(app)
      .post('/api/auth/passkeys/finish')
      .set(from(`${fresh}; ${flow}`, ann))
      .send({ response: {} })
      .expect(400)
  }
  // Nothing counted: Ann's password works at the address, and her change with the right current one too.
  await signIn('10.6.0.1', 'ann', password).expect(200)
  await request(app).post('/api/auth/password').set(from(fresh, ann)).send({ current: password, next: 'a new password 123' }).expect(200)
})

test('a password not given is no guess: someone with a password who sends none (the app asks it only then) counts nothing, for the address or the person; a wrong one still does, as an empty one does at the sign-in and for a new password', async () => {
  const { orm, app, ann, bea, signIn } = await setUp({ auth: authSettings({ PUBLIC_URL: 'https://pn.example' }) })
  const longAgo = new Date(Date.now() - 16 * 60_000) // (the password is asked then)
  const cookies = { [ann]: await signedInCookie(orm, ann, longAgo), [bea]: await signedInCookie(orm, bea, longAgo) }
  const post = (person: string, path: string, body: object, from = '10.0.0.1') =>
    request(app).post(path).set('Cookie', cookies[person]).set('X-Pumpernickel-Person', person).set('X-Forwarded-For', from).send(body)
  const refused = { error: 'The current password is wrong.' }
  for (let i = 0; i < 6; i++)
    for (const none of [{}, { password: '' }]) {
      await post(bea, '/api/auth/passkeys/start', { intent: 'add', ...none }).expect(403, refused)
      await post(bea, '/api/me/tokens', { name: 'A script', scope: 'read', ...none }).expect(403, refused)
      await post(ann, '/api/admin/invites', { role: 'member', ...none }).expect(403, refused)
      await post(ann, `/api/admin/users/${bea}/reset-link`, none).expect(403, refused)
    }
  await signIn('10.0.0.1', 'bea', password).expect(200) // the address counted nothing

  // Bea's own count is empty too: 10 wrong ones, from other addresses, are all answered; the 11th try isn't.
  for (let i = 0; i < 5; i++) {
    await post(bea, '/api/auth/passkeys/start', { intent: 'add', password: 'not it at all' }, `10.0.1.${i}`).expect(403, refused)
    await post(bea, '/api/auth/password', { current: '', next: 'a new password' }, `10.0.2.${i}`).expect(403, refused)
  }
  await post(bea, '/api/auth/passkeys/start', { intent: 'add', password }, '10.0.3.1').expect(429, tooMany)
  for (let i = 0; i < 10; i++) await signIn('10.0.4.1', `name${i}`, '').expect(401, wrong)
  await signIn('10.0.4.1', 'bea', password).expect(429, tooMany)
})

test('the 429 of failed sign-ins is in the language of the request', async () => {
  const { signIn } = await setUp({ rateLimit: { rules: { signIn: { limit: 1, windowMs: 60_000 } } } })
  await signIn('10.0.0.1', 'bea').expect(401)
  expect((await signIn('10.0.0.1', 'bea').set('Accept-Language', 'de-DE').expect(429)).body).toEqual({
    error: 'Zu viele fehlgeschlagene Anmeldungen. Versuch es in einer Minute nochmal.',
  })
})

test('RATE_LIMIT=off: no limit on failed sign-ins either', async () => {
  const { signIn } = await setUp({ rateLimit: { scale: 0 } })
  for (let i = 0; i < 12; i++) await signIn('10.0.0.1', 'bea').expect(401)
  await signIn('10.0.0.1', 'bea', password).expect(200)
})

test('after signing in, the general limits count per person: two people behind one address each have their own', async () => {
  const { orm, app, ann, bea } = await setUp({ rateLimit: { rules: { general: { limit: 3, windowMs: 60_000 } } } })
  const cookies = { ann: await signedInCookie(orm, ann), bea: await signedInCookie(orm, bea) }
  const get = (cookie?: string) => {
    const call = request(app).get('/api/settings').set('X-Forwarded-For', '10.9.9.9')
    return cookie ? call.set('Cookie', cookie) : call
  }
  for (let i = 0; i < 3; i++) await get(cookies.ann).expect(200)
  await get(cookies.ann).expect(429)
  for (let i = 0; i < 3; i++) await get(cookies.bea).expect(200) // her own count, from the same address
  await get(cookies.bea).expect(429)
  for (let i = 0; i < 3; i++) await get().expect(401) // nobody signed in: the address's count
  await get().expect(429)
})

test('an API token’s requests count per its person, as their session’s do; a refused token’s per address', async () => {
  const { orm, app, ann, bea } = await setUp({ rateLimit: { rules: { general: { limit: 3, windowMs: 60_000 } } } })
  const bearer = async (personId: string) => ({
    Authorization: `Bearer ${(await makeApiToken(orm.em.fork(), personId, { name: 'A script', scope: 'read' })).token}`,
  })
  const tokens = { ann: await bearer(ann), bea: await bearer(bea) }
  const get = (headers: Record<string, string> = {}) => request(app).get('/api/me').set('X-Forwarded-For', '10.9.9.9').set(headers)
  for (let i = 0; i < 2; i++) await get(tokens.ann).expect(200)
  await get({ Cookie: await signedInCookie(orm, ann) }).expect(200) // the same person: the same count
  await get(tokens.ann).expect(429)
  for (let i = 0; i < 3; i++) await get(tokens.bea).expect(200) // her own count, from the same address
  await get(tokens.bea).expect(429)
  for (let i = 0; i < 3; i++) await get({ Authorization: `Bearer pn_${'A'.repeat(43)}` }).expect(401)
  await get().expect(429) // nobody: the address's count
})

test('a token’s refused requests use up none of its person’s route limits (export, imports, live calls); one it may make counts', async () => {
  const { orm, app, bea } = await setUp({ rateLimit: { rules: { export: { limit: 2, windowMs: 60_000 }, live: { limit: 2, windowMs: 60_000 } } } })
  const bearer = async (scope: 'read' | 'write') => ({
    Authorization: `Bearer ${(await makeApiToken(orm.em.fork(), bea, { name: 'A script', scope })).token}`,
  })
  const reads = await bearer('read')
  const writes = await bearer('write')
  const cookie = { Cookie: await signedInCookie(orm, bea) }
  const get = (path: string, headers: Record<string, string>) => request(app).get(path).set('X-Forwarded-For', '10.9.9.9').set(headers)
  // Routes a token can't reach (403 token-scope) and a read token's change (403 read-only), each over the limit.
  for (let i = 0; i < 3; i++) await get('/api/export.json', reads).expect(403)
  for (let i = 0; i < 3; i++) await get('/api/foods/barcode/4000000000000', writes).expect(403)
  for (let i = 0; i < 3; i++)
    await request(app).post('/api/reminders/test').set('X-Forwarded-For', '10.9.9.9').set(reads).set('X-Pumpernickel', '1').expect(403)
  // Her own export and lookups in the app are hers still.
  await get('/api/export.json', cookie).expect(200)
  await get('/api/foods/ref/bls:none', cookie).expect(404)
  // A route on the token's list counts as hers: the second of the window, then the app's third is over.
  await get('/api/foods/ref/bls:none', writes).expect(404)
  await get('/api/foods/ref/bls:none', cookie).expect(429)
})
