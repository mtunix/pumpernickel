// A sign-in link from the command line (cli.ts) and POST /api/auth/link (auth.routes.ts): once, within 15 minutes, also
// with PASSWORD_LOGIN=false; a session it starts may set a password without the old one; the log never has the token.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createApp } from '../app.ts'
import { runCli } from '../cli.ts'
import { openDatabase } from '../db.ts'
import type { Orm } from '../platform/orm.ts'
import { longTest } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { createLink } from './links.ts'
import { authSettings, type AuthSettings } from './settings.ts'
import { Invite } from './entities.ts'

vi.setConfig({ testTimeout: longTest(30_000) })

/** A SQLite file the server has open (as main.ts opens it), with Ann (admin, no password yet) and Bea (member). */
let dir: string
let orm: Orm
let env: Record<string, string>
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'pumpernickel-cli-'))
  env = { DB_PATH: join(dir, 'training.db'), PUBLIC_URL: 'https://pumpernickel.example.com' }
  orm = await openDatabase(env.DB_PATH)
  await orm.em.fork().nativeUpdate(User, { id: await firstUserId(orm.em.fork()) }, { username: 'ann' })
  await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
})
afterEach(async () => {
  await orm.close()
  rmSync(dir, { recursive: true, force: true })
})

const unknown = { error: 'This link is not valid. Check that it was copied whole.', reason: 'unknown' }
const tokenOf = (out: string) => /\/login\/link\?token=([\w-]+)$/.exec(out)?.[1] ?? ''

function server(auth: AuthSettings = authSettings({})) {
  const logged: string[] = []
  const app = createApp(orm, {}, { auth, log: (line) => logged.push(line) })
  return { app, logged, use: (token: string) => request(app).post('/api/auth/link').send({ token }) }
}

test('login-link <username> prints a link (PUBLIC_URL as its start) while the server has the file open; it signs that person in, once', async () => {
  const printed = await runCli(['login-link', ' Bea '], env)
  expect(printed.code).toBe(0)
  expect(printed.out).toMatch(
    /^A sign-in link for "bea", valid 15 minutes and once \(a new one replaces it\):\nhttps:\/\/pumpernickel\.example\.com\/login\/link\?token=[\w-]{43}$/,
  )
  const { app, logged, use } = server()
  const token = tokenOf(printed.out)
  const signedIn = await use(token).expect(200)
  expect(signedIn.body).toMatchObject({ username: 'bea', role: 'member' })
  const cookie = signedIn.headers['set-cookie'][0].split(';')[0]
  expect((await request(app).get('/api/me').set('Cookie', cookie).expect(200)).body.username).toBe('bea')
  expect((await request(app).get('/api/auth/sessions').set('Cookie', cookie).expect(200)).body[0].method).toBe('link')
  await use(token).expect(404, { error: 'This link has been used already. Each link works once.', reason: 'used' })
  expect(logged).toEqual(['Sign-in link used: "bea" signed in.'])
  expect(logged.join('\n')).not.toContain(token)
  // Without PUBLIC_URL the link starts with the server's address to fill in.
  expect((await runCli(['login-link', 'ann'], { DB_PATH: env.DB_PATH })).out).toMatch(/\nhttp:\/\/<this server>\/login\/link\?token=/)
})

test('a link works 15 minutes; a newer one for the same person replaces it; a made-up one is unknown', async () => {
  const { use } = server()
  const bea = (await orm.em.fork().findOneOrFail(User, { username: 'bea' })).id
  const made = new Date(Date.now() - 15 * 60_000 - 1000)
  const old = await createLink(orm.em.fork(), 'login', bea, made)
  await use(old).expect(404, { error: 'This link has expired. Ask for a new one.', reason: 'expired' })
  const first = tokenOf((await runCli(['login-link', 'bea'], env)).out)
  const second = tokenOf((await runCli(['login-link', 'bea'], env)).out)
  await use(first).expect(404, unknown)
  await use(second).expect(200)
  await use('x'.repeat(43)).expect(404, unknown)
  await use('').expect(404)
  // The setup link is no sign-in link.
  const setup = await createLink(orm.em.fork(), 'setup', bea)
  await use(setup).expect(404, unknown)
})

test('password login off: the link signs in all the same', async () => {
  // (PASSWORD_LOGIN=false stops the start while there is no other way to sign in: settings.ts. The link is none.)
  expect(() => authSettings({ PASSWORD_LOGIN: 'false' })).toThrow(/no way to sign in/)
  const { app, use } = server({ ...authSettings({}), passwordLogin: false })
  await request(app).post('/api/auth/login').send({ username: 'bea', password: 'anything at all' }).expect(403)
  await use(tokenOf((await runCli(['login-link', 'bea'], env)).out)).expect(200)
})

test('signed in by a link, the person sets a password without the old one, for 15 minutes; then signs in with it', async () => {
  const { app, use } = server()
  await orm.em.fork().nativeUpdate(User, { username: 'bea' }, { passwordHash: 'scrypt$32768$8$1$forgotten$forgotten' })
  const signedIn = await use(tokenOf((await runCli(['login-link', 'bea'], env)).out)).expect(200)
  const cookie = signedIn.headers['set-cookie'][0].split(';')[0]
  await request(app).post('/api/auth/password').set('Cookie', cookie).send({ next: 'a brand new one' }).expect(200)
  await request(app).post('/api/auth/login').send({ username: 'bea', password: 'a brand new one' }).expect(200)
})

test('the command refuses: no such person, a disabled one, AUTH=none, a wrong command; a person disabled after the link was made is not signed in', async () => {
  expect(await runCli(['login-link', 'zoe'], env)).toEqual({ out: 'Nobody has the username "zoe".', code: 1 })
  const link = tokenOf((await runCli(['login-link', 'bea'], env)).out)
  await orm.em.fork().nativeUpdate(User, { username: 'bea' }, { disabledAt: new Date().toISOString() })
  expect(await runCli(['login-link', 'bea'], env)).toEqual({ out: '"bea" is disabled: an admin enables them again first (More → Users).', code: 1 })
  await orm.em.fork().nativeUpdate(User, { username: 'bea' }, { deleteAfter: new Date(Date.now() + 86_400_000).toISOString() })
  expect(await runCli(['login-link', 'bea'], env)).toEqual({ out: '"bea" is deleted: an admin undoes the delete first (More → Users).', code: 1 })
  await orm.em.fork().nativeUpdate(User, { username: 'bea' }, { deleteAfter: null })
  await server().use(link).expect(404, unknown)
  expect(await runCli(['login-link', 'ann'], { ...env, AUTH: 'none' })).toEqual({ out: 'AUTH=none: nobody signs in, so there are no sign-in links.', code: 1 })
  expect(await runCli(['login-link'], env)).toEqual({
    out: 'Usage: node server/cli.ts login-link <username>\n       node server/cli.ts backup <file>',
    code: 2,
  })
  expect(await runCli(['something'], env)).toEqual({ out: 'Usage: node server/cli.ts login-link <username>\n       node server/cli.ts backup <file>', code: 2 })
  await expect(runCli(['login-link', 'ann'], { ...env, AUTH: 'header' })).rejects.toThrow(/AUTH=header/)
  // With AUTH=none the route isn't there.
  await server(authSettings({ AUTH: 'none' }))
    .use(link)
    .expect(404)
  expect(await orm.em.fork().count(Invite, { kind: 'login' })).toBe(1)
})
