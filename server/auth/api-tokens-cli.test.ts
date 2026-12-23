// node server/cli.ts api-token, api-tokens, revoke-token (cli.ts): a person's API tokens made, listed and revoked by
// whoever runs the server, on the file the server has open (as link.test.ts's sign-in link); a token made so works at
// once, one revoked so is refused at once.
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
import { makeApiToken } from './api-tokens.ts'
import { authSettings } from './settings.ts'
import { ApiToken } from './entities.ts'

vi.setConfig({ testTimeout: longTest(30_000) })

/** A SQLite file the server has open (as main.ts opens it), with Ann (admin) and Bea (member). */
let dir: string
let orm: Orm
let env: Record<string, string>
let ann: string
let bea: string
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'pumpernickel-cli-'))
  env = { DB_PATH: join(dir, 'training.db') }
  orm = await openDatabase(env.DB_PATH)
  ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann' })
  bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
})
afterEach(async () => {
  await orm.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The server on the file (AUTH=accounts). */
const server = () => createApp(orm, {}, { auth: authSettings({}), rateLimit: { scale: 0 }, log: () => {} })
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

const usage = [
  'Usage: node server/cli.ts login-link <username>',
  '       node server/cli.ts api-token <username> <read|write> <name> [--expires <time>]',
  '       node server/cli.ts api-tokens <username>',
  '       node server/cli.ts revoke-token <username> <id>',
  '       node server/cli.ts backup <file>',
  '       node server/cli.ts migrate-dry-run <file>',
  '       node server/cli.ts row-counts [file]',
].join('\n')

test('api-token <username> <read|write> <name> prints the token alone (to pipe it on), and apart that it is shown once; it works at once, with its name, scope and end', async () => {
  const made = await runCli(['api-token', ' Bea ', 'write', 'Claude on the laptop'], env)
  expect(made).toEqual({
    out: expect.stringMatching(/^pn_[\w-]{43}$/),
    note: 'A write API token "Claude on the laptop" for "bea", until revoked. It is shown this once: keep it as safe as a password.',
    code: 0,
  })
  expect((await request(server()).get('/api/me').set(bearer(made.out)).expect(200)).body.id).toBe(bea)
  expect((await request(server()).get('/api/me/token').set(bearer(made.out)).expect(200)).body).toMatchObject({
    name: 'Claude on the laptop',
    scope: 'write',
    expiresAt: null,
  })
  // --expires: a time with its zone, kept in UTC. The name as JSON, so it stays one line.
  const until = await runCli(['api-token', 'bea', 'read', '  A\tscript ', '--expires', '2099-06-01T02:00:00+02:00'], env)
  expect(until).toMatchObject({
    note: 'A read API token "A\\tscript" for "bea", until 2099-06-01T00:00:00.000Z. It is shown this once: keep it as safe as a password.',
    code: 0,
  })
  expect((await request(server()).get('/api/me/token').set(bearer(until.out)).expect(200)).body).toMatchObject({
    name: 'A\tscript',
    scope: 'read',
    expiresAt: '2099-06-01T00:00:00.000Z',
  })
})

test('api-tokens <username> lists theirs, newest first, never a token, each name as JSON (a tab or line break in it breaks no column or line); revoke-token <username> <id> revokes one of theirs, refused at once; another’s id is none of theirs', async () => {
  const older = await makeApiToken(orm.em.fork(), bea, { name: 'Claude on the laptop', scope: 'write' }, new Date('2026-12-19T10:00:00.000Z'))
  const newer = await makeApiToken(
    orm.em.fork(),
    bea,
    { name: 'A\tscript\nof mine', scope: 'read', expiresAt: '2099-06-01T00:00:00.000Z' },
    new Date('2026-12-20T10:00:00.000Z'),
  )
  await request(server()).get('/api/me').set(bearer(older.token)).expect(200)
  const { lastUsedAt } = await orm.em.fork().findOneOrFail(ApiToken, { id: older.row.id })
  const listed = await runCli(['api-tokens', 'bea'], env)
  expect(listed).toEqual({
    out: [
      'id\tname\tscope\tcreated\tlast used\texpires',
      `${newer.row.id}\t"A\\tscript\\nof mine"\tread\t2026-12-20T10:00:00.000Z\tnever\t2099-06-01T00:00:00.000Z`,
      `${older.row.id}\t"Claude on the laptop"\twrite\t2026-12-19T10:00:00.000Z\t${lastUsedAt}\tnever`,
    ].join('\n'),
    code: 0,
  })
  expect(listed.out).not.toContain(older.token.slice(3))
  expect(await runCli(['api-tokens', 'ann'], env)).toEqual({ out: '"ann" has no API tokens.', code: 0 })
  // Bea's token by Ann's name, or no id at all: none of theirs.
  expect(await runCli(['revoke-token', 'ann', older.row.id], env)).toEqual({ out: `"ann" has no API token with the id "${older.row.id}".`, code: 1 })
  expect(await runCli(['revoke-token', 'bea', 'nonsense'], env)).toEqual({ out: '"bea" has no API token with the id "nonsense".', code: 1 })
  await request(server()).get('/api/me').set(bearer(older.token)).expect(200)
  expect(await runCli(['revoke-token', 'bea', older.row.id], env)).toEqual({ out: 'Revoked the write API token "Claude on the laptop" of "bea".', code: 0 })
  await request(server()).get('/api/me').set(bearer(older.token)).expect(401)
  await request(server()).get('/api/me').set(bearer(newer.token)).expect(200)
  expect(await runCli(['revoke-token', 'bea', newer.row.id], env)).toEqual({ out: 'Revoked the read API token "A\\tscript\\nof mine" of "bea".', code: 0 })
})

test('the commands refuse: nobody by the name, making for a disabled or deleted person, a name or end not right, the 11th token, AUTH=none or header; anything else is the usage', async () => {
  for (const args of [
    ['api-token', 'zoe', 'write', 'A script'],
    ['api-tokens', 'zoe'],
    ['revoke-token', 'zoe', crypto.randomUUID()],
  ])
    expect(await runCli(args, env)).toEqual({ out: 'Nobody has the username "zoe".', code: 1 })
  for (const name of ['', '   ', 'x'.repeat(61)])
    expect(await runCli(['api-token', 'bea', 'write', name], env)).toEqual({ out: 'The name must be 1 to 60 characters.', code: 1 })
  for (const time of ['2099-06-01', '2099-06-01T00:00:00', 'soon'])
    expect(await runCli(['api-token', 'bea', 'write', 'A script', '--expires', time], env)).toEqual({
      out: '--expires is a time with its zone, e.g. 2027-06-01T00:00:00Z.',
      code: 1,
    })
  expect(await runCli(['api-token', 'bea', 'write', 'A script', '--expires', '2020-06-01T00:00:00Z'], env)).toEqual({
    out: '--expires must be in the future.',
    code: 1,
  })
  for (let n = 0; n < 10; n++) await makeApiToken(orm.em.fork(), bea, { name: 'A script', scope: 'write' })
  expect(await runCli(['api-token', 'bea', 'write', 'The eleventh'], env)).toEqual({
    out: '"bea" has 10 API tokens already: revoke one first (api-tokens, revoke-token).',
    code: 1,
  })
  expect(await orm.em.fork().count(ApiToken, {})).toBe(10)
  await orm.em.fork().nativeUpdate(User, { id: ann }, { disabledAt: new Date().toISOString() })
  expect(await runCli(['api-token', 'ann', 'write', 'A script'], env)).toEqual({
    out: '"ann" is disabled: an admin enables them again first (More → Users).',
    code: 1,
  })
  await orm.em.fork().nativeUpdate(User, { id: ann }, { deleteAfter: new Date(Date.now() + 86_400_000).toISOString() })
  expect(await runCli(['api-token', 'ann', 'write', 'A script'], env)).toEqual({
    out: '"ann" is deleted: an admin undoes the delete first (More → Users).',
    code: 1,
  })
  expect(await orm.em.fork().count(ApiToken, { personId: ann })).toBe(0)

  // Tokens are for AUTH=accounts only (the database isn't opened).
  const nowhere = { DATABASE_URL: 'sqlite:///nonexistent/never-opened.db' }
  const proxy = { AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1, ::1', AUTH_ADMINS: 'ann' }
  for (const args of [
    ['api-token', 'bea', 'write', 'A script'],
    ['api-tokens', 'bea'],
    ['revoke-token', 'bea', crypto.randomUUID()],
  ]) {
    expect(await runCli(args, { ...nowhere, AUTH: 'none' })).toEqual({ out: 'AUTH=none: nobody signs in, so there are no API tokens.', code: 1 })
    expect(await runCli(args, { ...nowhere, ...proxy })).toEqual({
      out: 'AUTH=header: the proxy in front signs people in; API tokens are for AUTH=accounts only.',
      code: 1,
    })
  }

  for (const args of [
    ['api-token', 'bea', 'admin', 'A script'],
    ['api-token', 'bea', 'write'],
    ['api-token', 'bea', 'write', 'A script', 'more'],
    ['api-token', 'bea', 'write', 'A script', '--expires'],
    ['api-tokens'],
    ['api-tokens', 'bea', 'ann'],
    ['revoke-token', 'bea'],
    ['revoke-token', 'bea', 'one', 'two'],
  ])
    expect(await runCli(args, env), args.join(' ')).toEqual({ out: usage, code: 2 })
})
