// The people of an instance (users). Every row of someone's data has their user_id (owner.ts). A request is the
// signed-in person's (auth/sessions.ts); with AUTH=none, the first user's: the oldest admin (firstUserId). The migration
// that made this table made that first user, and gave it every row there was.
// password_hash is the sign-in's (auth/passwords.ts); a disabled person (disabled_at) can't sign in; a deleted one is
// disabled with delete_after set, when the purge (auth/purge.ts) removes them and every row of theirs (30 days later).
// switch_pin_hash is the account switcher's PIN (auth/switch.ts), hashed as a password is. The admin's list of people
// (auth/people.ts) shows these columns, never anything of a person's data. What a username may be is here too
// (usernameProblem), for every way in that names someone.
import { randomUUID } from 'node:crypto'
import { defineEntity, p, type EntityManager, type InferEntity } from '@mikro-orm/core'

/**
 * A person. id: a UUID (text in SQLite, uuid in Postgres: the same lower-case text in and out on both, and it sorts
 * the same, byte by byte). username: unique, lower-case. Timestamps are ISO strings, as everywhere in the app.
 */
export const User = defineEntity({
  name: 'User',
  tableName: 'users',
  properties: {
    id: p.uuid().primary(),
    username: p.text().unique(),
    displayName: p.text(),
    passwordHash: p.text().nullable(), // none yet: nobody signs in
    switchPinHash: p.text().nullable(), // the optional PIN of the account switcher
    role: p.text(), // 'admin' (manages the accounts, never sees anyone's data) or 'member'
    createdAt: p.text(), // ISO timestamp
    lastSignInAt: p.text().nullable(), // ISO timestamp of the last sign-in (any way in), for the admin's list
    disabledAt: p.text().nullable(), // can't sign in; its data is kept until deleteAfter
    deleteAfter: p.text().nullable(), // ISO timestamp: when a closed account's data goes
  },
  checks: [
    { name: 'users_username_check', expression: "username <> '' AND username = lower(username)" },
    { name: 'users_display_name_check', expression: "display_name <> ''" },
    { name: 'users_role_check', expression: "role IN ('admin', 'member')" },
  ],
})

export type UserRow = InferEntity<typeof User>
export type Role = 'admin' | 'member'

/**
 * Adds a person (id: a new UUID unless given, now as created_at) and returns their id. The username is stored lower-case. Only
 * the row: what every person needs to start (their first plan) is startUser's (db.ts).
 */
export async function createUser(
  em: EntityManager,
  user: { id?: string; username: string; displayName: string; role: Role; createdAt?: string; passwordHash?: string },
) {
  const id = user.id ?? randomUUID()
  await em.insert(User, {
    id,
    username: user.username.toLowerCase(),
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt ?? new Date().toISOString(),
    passwordHash: user.passwordHash ?? null,
  })
  return id
}

/**
 * The first person: the oldest admin (by created_at, then id); every request's with AUTH=none, and (unless disabled)
 * the one the setup claims. Throws when there is none: then no request can be answered (rather than be someone
 * else's, or no one's).
 */
export async function firstUserId(em: EntityManager) {
  const [first] = await em.find(User, { role: 'admin' }, { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], limit: 1, fields: ['id'] })
  if (!first) throw new Error('There is no admin in the users table, so no request can be answered.')
  return first.id
}

/** The people whose data the background work (reminders, completing past days) is done for: all but disabled ones. */
export async function activeUsers(em: EntityManager) {
  return em.find(User, { disabledAt: null }, { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
}

/**
 * The id text names, as it is stored (lower-case), when it is a UUID: a person's, a session's, a token's; else
 * undefined, for "none" (a query with anything else is an error in Postgres's uuid column).
 */
export function uuidOf(text: string) {
  const id = text.toLowerCase()
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : undefined
}

/** Usernames: 1 to 64 of a–z, 0–9, '.', '_', '-', after trimming and lower-casing. */
export const usernameLength = { min: 1, max: 64 } as const

/** A username as it is stored and looked up: trimmed and lower-case ("  Ann.B " → "ann.b"). */
export const normalUsername = (name: string) => name.trim().toLowerCase()

/** What is wrong with a (normalUsername) username, or undefined. */
export function usernameProblem(name: string): 'length' | 'characters' | undefined {
  if (name.length < usernameLength.min || name.length > usernameLength.max) return 'length'
  if (!/^[a-z0-9._-]+$/.test(name)) return 'characters'
  return undefined
}

/**
 * A username nobody (but except) has for a name from elsewhere (a trusted proxy's header, an OIDC provider's
 * preferred_username or e-mail address), lower-case already: the name itself where a username can be it; else its part
 * before an @ with what a username can't have made '-' ('person' if nothing is left); with -2, -3, … where taken. Only
 * shown: who someone is is their identity (auth/entities.ts), never this.
 */
export async function freeUsername(em: EntityManager, name: string, except?: string) {
  const base = !usernameProblem(name)
    ? name
    : name
        .split('@')[0]
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, usernameLength.max - 8) || 'person'
  const taken = async (username: string) => !!(await em.findOne(User, except ? { username, id: { $ne: except } } : { username }, { fields: ['id'] }))
  if (!(await taken(base))) return base
  for (let n = 2; ; n++) {
    const username = `${base.slice(0, usernameLength.max - 8)}-${n}`
    if (!(await taken(username))) return username
  }
}
