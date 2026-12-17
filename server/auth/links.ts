// One-time links (the invites table): the admin's setup link (printed at start, setup.ts) and the CLI's sign-in link
// (cli.ts). A link is a random token (tokens.ts) in its address; the table keeps its SHA-256, what it is for, for whom,
// until when, and when it was used. Each works once, until it expires; a new one of a kind for a person replaces the
// ones before it that weren't used.
import type { EntityManager } from '@mikro-orm/core'
import { Invite, type InviteKind } from './tables.ts'
import { hashToken, isToken, newToken } from './tokens.ts'

const minute = 60_000

/** How long a link works. */
export const linkLifetimeMs: Record<'setup' | 'login', number> = { setup: 24 * 60 * minute, login: 15 * minute }

/** Why a link doesn't work. */
export type LinkProblem = 'unknown' | 'used' | 'expired'

/**
 * A new link of kind for the person personId: its token (only ever shown once, in the address). Earlier links of the
 * kind for them that weren't used stop working (for 'setup': every earlier setup link, used or not).
 */
export async function createLink(em: EntityManager, kind: 'setup' | 'login', personId: string, now = new Date(), createdBy?: string) {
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

export type LinkCheck = { ok: true; personId: string } | { ok: false; problem: LinkProblem }

/** The link of kind token names, if it still works: its person; else why not. Doesn't use it. */
export async function checkLink(em: EntityManager, kind: InviteKind, token: unknown, now = new Date()): Promise<LinkCheck> {
  if (!isToken(token)) return { ok: false, problem: 'unknown' }
  const link = await em.findOne(Invite, { tokenHash: hashToken(token), kind })
  if (!link?.personId) return { ok: false, problem: 'unknown' }
  if (link.usedAt) return { ok: false, problem: 'used' }
  if (Date.parse(link.expiresAt) <= now.getTime()) return { ok: false, problem: 'expired' }
  return { ok: true, personId: link.personId }
}

/**
 * Uses the link of kind token names, once: its person, or why it doesn't work. Of two requests with the same link at
 * the same time only one gets the person (the row is marked used only where it wasn't yet). Call it inside the
 * transaction of what the link does, so a failure there leaves the link unused.
 */
export async function useLink(em: EntityManager, kind: InviteKind, token: unknown, now = new Date()): Promise<LinkCheck> {
  const checked = await checkLink(em, kind, token, now)
  if (!checked.ok) return checked
  const marked = await em.nativeUpdate(Invite, { tokenHash: hashToken(token as string), usedAt: null }, { usedAt: now.toISOString() })
  return marked === 1 ? checked : { ok: false, problem: 'used' }
}
