// Redeeming a one-time link (redeem.ts), at the module: SQLite in memory, ways in as plain values, a fake startUser at
// the edge; times passed as now.
import type { EntityManager } from '@mikro-orm/core'
import { testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { createLink } from './links.ts'
import { redeemLink, type Names } from './redeem.ts'
import { authSettings } from './settings.ts'
import { Invite } from './entities.ts'
import { hashToken } from './tokens.ts'

const settings = authSettings({ PUBLIC_URL: 'https://pn.example', OIDC_ISSUER: 'https://id.example', OIDC_CLIENT_ID: 'pn', OIDC_CLIENT_SECRET: 'secret' })
const password = { kind: 'password', hash: 'scrypt$stand-in' } as const
const typed = (username: string): Names => ({ username, displayName: username.toUpperCase(), ifTaken: 'refuse' })

/** The admin the migrations made (no way in yet: the setup is open), and what startUser was called with. */
async function setUp() {
  const { orm } = await testDatabase()
  const admin = await firstUserId(orm.em.fork())
  const started: EntityManager[] = []
  const deps = { settings, startUser: async (em: EntityManager) => void started.push(em) }
  return { orm, em: () => orm.em.fork(), admin, deps, started }
}

const usedAt = async (em: EntityManager, token: string) => (await em.findOneOrFail(Invite, { tokenHash: hashToken(token) })).usedAt ?? null

describe('setup', () => {
  test('closed when it is used (an admin got a way in since the link was made): refused, the admin unchanged, the link unused', async () => {
    const { em, admin, deps } = await setUp()
    const token = await createLink(em(), 'setup', admin)
    await createUser(em(), { username: 'cid', displayName: 'Cid', role: 'admin', passwordHash: 'scrypt$cid' })
    expect(await redeemLink(em(), deps, { kind: 'setup', token, names: typed('boss'), wayIn: password })).toEqual({ ok: false, problem: 'closed' })
    expect(await em().findOneOrFail(User, { id: admin })).toMatchObject({ username: 'admin', passwordHash: null })
    expect(await usedAt(em(), token)).toBeNull()
  })
})
