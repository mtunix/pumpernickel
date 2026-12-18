// One-time links (the invites table): the admin's setup link (printed at start, setup.ts), the CLI's sign-in link
// (cli.ts), an admin's invite to a new person and an admin's reset link for a person (people.ts). A link is a random
// token (tokens.ts) in its address; the table keeps its SHA-256, what it is for, for whom (an invite: the role the new
// person gets; once used, who it made), until when, and when it was used. Each works once, until it expires; a new
// one of a kind for a person replaces the ones before it that weren't used.
import type { EntityManager } from '@mikro-orm/core'
import { User, type Role } from '../platform/users.ts'
import { Invite, type InviteKind } from './entities.ts'
import { hashToken, isToken, newToken } from './tokens.ts'

const minute = 60_000

/**
 * How long a link works. An invite a week (the decision: a new person may take a few days to get to it); a reset link
 * a day: it lets whoever holds it take over the account, so it is short, but long enough to reach the person through
 * a chat and be used the same day.
 */
export const linkLifetimeMs: Record<InviteKind, number> = {
  setup: 24 * 60 * minute,
  login: 15 * minute,
  invite: 7 * 24 * 60 * minute,
  reset: 24 * 60 * minute,
}

/** Why a link doesn't work. */
export type LinkProblem = 'unknown' | 'used' | 'expired'

/** The links that are for a person there is: all but invites. */
export type PersonLinkKind = Exclude<InviteKind, 'invite'>

/**
 * A new link of kind for the person personId: its token (only ever shown once, in the address). Earlier links of the
 * kind for them that weren't used stop working (for 'setup': every earlier setup link, used or not).
 */
export async function createLink(em: EntityManager, kind: PersonLinkKind, personId: string, now = new Date(), createdBy?: string) {
  const { token, hash } = newToken()
  await em.transactional(async (tx) => {
    await tx.nativeDelete(Invite, kind === 'setup' ? { kind } : { kind, personId, usedAt: null })
    await tx.insert(Invite, {
      tokenHash: hash,
      kind,
      personId,
      createdBy: createdBy ?? null,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + linkLifetimeMs[kind]).toISOString(),
    })
  })
  return token
}

/**
 * A new invite: a link that makes one new person with role (and signs them in), made by the admin createdBy; note says
 * for whom, for the admin's list. Its token (shown once) and its hash (the id the list and withdrawing use).
 */
export async function createInvite(em: EntityManager, invite: { role: Role; note: string | null; createdBy: string }, now = new Date()) {
  const { token, hash } = newToken()
  const expiresAt = new Date(now.getTime() + linkLifetimeMs.invite).toISOString()
  await em.insert(Invite, {
    tokenHash: hash,
    kind: 'invite',
    role: invite.role,
    note: invite.note,
    personId: null,
    createdBy: invite.createdBy,
    createdAt: now.toISOString(),
    expiresAt,
  })
  return { token, id: hash, expiresAt }
}

export type LinkCheck = { ok: true; personId: string } | { ok: false; problem: LinkProblem }
export type InviteCheck = { ok: true; role: Role } | { ok: false; problem: LinkProblem }

/** The link row of kind token names, if it still works; else why not. */
async function findLink(em: EntityManager, kind: InviteKind, token: unknown, now: Date) {
  if (!isToken(token)) return { ok: false, problem: 'unknown' } as const
  const link = await em.findOne(Invite, { tokenHash: hashToken(token), kind })
  if (!link) return { ok: false, problem: 'unknown' } as const
  if (link.usedAt) return { ok: false, problem: 'used' } as const
  if (Date.parse(link.expiresAt) <= now.getTime()) return { ok: false, problem: 'expired' } as const
  // An admin's invite or reset link works only while its maker is an admin who can sign in: disabling, deleting or
  // demoting them ends their open links too. (The setup and CLI links have no maker.)
  if (link.createdBy) {
    const maker = await em.findOne(User, { id: link.createdBy }, { fields: ['role', 'disabledAt'] })
    if (!maker || maker.role !== 'admin' || maker.disabledAt) return { ok: false, problem: 'unknown' } as const
  }
  return { ok: true, link } as const
}

/** The link of kind token names, if it still works: its person; else why not. Doesn't use it. */
export async function checkLink(em: EntityManager, kind: PersonLinkKind, token: unknown, now = new Date()): Promise<LinkCheck> {
  const found = await findLink(em, kind, token, now)
  if (!found.ok) return found
  if (!found.link.personId) return { ok: false, problem: 'unknown' }
  return { ok: true, personId: found.link.personId }
}

/** The invite token names, if it still works: the role it gives; else why not. Doesn't use it. */
export async function checkInvite(em: EntityManager, token: unknown, now = new Date()): Promise<InviteCheck> {
  const found = await findLink(em, 'invite', token, now)
  if (!found.ok) return found
  const { role } = found.link
  if (role !== 'admin' && role !== 'member') return { ok: false, problem: 'unknown' }
  return { ok: true, role }
}

/** Marks the link token names used, only where it wasn't yet: whether this call did (of two at once, one does). */
const markUsed = async (em: EntityManager, token: string, now: Date) =>
  (await em.nativeUpdate(Invite, { tokenHash: hashToken(token), usedAt: null }, { usedAt: now.toISOString() })) === 1

/**
 * Uses the link of kind token names, once: its person, or why it doesn't work. Of two requests with the same link at
 * the same time only one gets the person (the row is marked used only where it wasn't yet). Call it inside the
 * transaction of what the link does, so a failure there leaves the link unused.
 */
export async function useLink(em: EntityManager, kind: PersonLinkKind, token: unknown, now = new Date()): Promise<LinkCheck> {
  const checked = await checkLink(em, kind, token, now)
  if (!checked.ok) return checked
  return (await markUsed(em, token as string, now)) ? checked : { ok: false, problem: 'used' }
}

/** Uses the invite token names, once (as useLink): the role it gives, or why it doesn't work. */
export async function useInvite(em: EntityManager, token: unknown, now = new Date()): Promise<InviteCheck> {
  const checked = await checkInvite(em, token, now)
  if (!checked.ok) return checked
  return (await markUsed(em, token as string, now)) ? checked : { ok: false, problem: 'used' }
}
