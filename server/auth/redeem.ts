// Redeeming a one-time link (docs/reference/accounts.md, "Links"): the admin's setup link, an invite, a reset link, the
// CLI's sign-in link, each completed with a way in (a password: auth.routes.ts; a passkey: passkeys.ts; a provider's
// login: oidc.ts) or none (the sign-in link). links.ts makes and checks links; here one is used, once, in the same
// transaction as what it does: claims the first admin (setup), makes the new person (invite), ends every session of
// theirs and revokes every API token of theirs (reset), and stores the way in. A refusal in there (a username or a way
// in taken meanwhile) leaves the link unused; a person disabled since (reset, login) spends it.
//
// The callers' order: the fields (400), then checkRedemption (before the link is spent and before slow work, such as
// hashing a password), then the way in, then redeemLink, then signIn with what it answers, then the log.
import { UniqueConstraintViolationException, type EntityManager } from '@mikro-orm/core'
import { userEmIn } from '../platform/owner.ts'
import { createUser, freeUsername, User, type Role } from '../platform/users.ts'
import { checkInvite, checkLink, type InviteCheck, type LinkCheck, type LinkProblem, type PersonLinkKind } from './links.ts'
import { endEverySession } from './people.ts'
import type { WayIn } from './sessions.ts'
import type { AuthSettings } from './settings.ts'
import { adminCanSignIn } from './setup.ts'
import { attachWayIn, type NewWayIn } from './ways-in.ts'
import { Invite } from './entities.ts'
import { hashToken } from './tokens.ts'

/**
 * A new account's names: typed (refuse: a username someone else has is refused), or offered by a provider (number:
 * made free with a number where taken; without displayName, the username it got).
 */
export type Names = { username: string; displayName?: string; ifTaken: 'refuse' | 'number' }

/**
 * A link to redeem and what it is completed with. personId: an invite's, the new person's id (a passkey's user handle,
 * chosen at its start); a setup's or reset's, the person the link must be for (else 'unknown').
 */
export type Redemption =
  | { kind: 'setup'; token: unknown; names: Names; wayIn: NewWayIn; personId?: string }
  | { kind: 'invite'; token: unknown; names: Names; wayIn: NewWayIn; personId?: string }
  | { kind: 'reset'; token: unknown; wayIn: NewWayIn; personId?: string }
  | { kind: 'login'; token: unknown }

/** Why a link isn't redeemed: the link's problem, the setup closed, the username or the way in someone else's. */
export type RedeemProblem = LinkProblem | 'closed' | 'usernameTaken' | 'wayInTaken'

/** What startUser does for a new person (db.ts: their first plan; em is theirs), handed in by app.ts. */
type StartUser = (em: EntityManager) => Promise<void>

/** Whether someone (but the person except) has the username already. */
export const usernameTaken = async (em: EntityManager, username: string, except?: string) =>
  !!(await em.findOne(User, except ? { username, id: { $ne: except } } : { username }, { fields: ['id'] }))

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

/**
 * The person of a link of kind that works, if they may still sign in (not disabled since it was made); else why not.
 * (Read past em's identity map: the caller's em later reads the person as the link made them.)
 */
async function linkPerson(em: EntityManager, kind: 'reset' | 'login', token: unknown, now: Date) {
  const checked = await checkLink(em, kind, token, now)
  if (!checked.ok) return checked
  const person = await em.findOne(User, { id: checked.personId, disabledAt: null }, { disableIdentityMap: true })
  return person ? ({ ok: true, person } as const) : ({ ok: false, problem: 'unknown' } as const)
}

/**
 * Whether the link would work (and a typed username is free), without using it: the GET routes, a flow's start, and
 * before slow work. person: whom it is for (setup, reset, login; null for an invite); role: what the person is (an
 * invite: what it gives). The username is asked only once the link checked out (so only its holder learns whether a
 * name is someone's).
 */
export async function checkRedemption(
  em: EntityManager,
  settings: AuthSettings,
  link: { kind: Redemption['kind']; token: unknown; names?: Names },
  now = new Date(),
): Promise<
  | { ok: true; person: { id: string; username: string; displayName: string } | null; role: Role | null }
  | { ok: false; problem: Exclude<RedeemProblem, 'wayInTaken'> }
> {
  let person: { id: string; username: string; displayName: string; role: string } | null = null
  let role: Role | null = null
  if (link.kind === 'invite') {
    const checked = await checkInvite(em, link.token, now)
    if (!checked.ok) return checked
    role = checked.role
  } else if (link.kind === 'setup') {
    if (await adminCanSignIn(em, settings)) return { ok: false, problem: 'closed' }
    const checked = await checkLink(em, 'setup', link.token, now)
    if (!checked.ok) return checked
    person = await em.findOneOrFail(User, { id: checked.personId }, { disableIdentityMap: true }) // (as linkPerson)
  } else {
    const checked = await linkPerson(em, link.kind, link.token, now)
    if (!checked.ok) return checked
    person = checked.person
  }
  if (link.names?.ifTaken === 'refuse' && (await usernameTaken(em, link.names.username, person?.id))) return { ok: false, problem: 'usernameTaken' }
  const answer = person && { id: person.id, username: person.username, displayName: person.displayName }
  return { ok: true, person: answer, role: role ?? (person?.role as Role | undefined) ?? null }
}

/** The username and display name names give, in em: typed, or a provider's made free (but for the person except). */
async function namesIn(em: EntityManager, names: Names, except?: string) {
  const username = names.ifTaken === 'number' ? await freeUsername(em, names.username, except) : names.username
  return { username, displayName: names.displayName ?? username }
}

/**
 * Uses the link once and does what it does, all or nothing: claims the admin (setup, while still open), makes the person with the
 * invite's role and their own start (invite), ends every session of theirs and revokes their API tokens (reset);
 * stores the way in. A unique key refusing it (the transaction undone, so the link unused): usernameTaken when the
 * typed username is someone else's now, else wayInTaken where the way in is a passkey or a login (someone has it; also
 * a provider's username taken meanwhile), else thrown.
 */
export async function redeemLink(
  em: EntityManager,
  deps: { settings: AuthSettings; startUser: StartUser },
  link: Redemption,
  now = new Date(),
): Promise<{ ok: true; personId: string; username: string; role: Role; wayIn: WayIn } | { ok: false; problem: RedeemProblem }> {
  type Outcome = { ok: true; personId: string; username: string; role: Role; wayIn: WayIn } | { ok: false; problem: RedeemProblem }
  let except: string | undefined
  try {
    return await em.transactional(async (tx): Promise<Outcome> => {
      if (link.kind === 'invite') {
        const used = await useInvite(tx, link.token, now)
        if (!used.ok) return used
        const { username, displayName } = await namesIn(tx, link.names)
        const personId = await createUser(tx, { id: link.personId, username, displayName, role: used.role })
        await tx.nativeUpdate(Invite, { tokenHash: hashToken(link.token as string) }, { personId }) // who it made
        const wayIn = await attachWayIn(tx, personId, link.wayIn, now)
        await deps.startUser(userEmIn(tx, personId))
        return { ok: true, personId, username, role: used.role, wayIn }
      }
      if (link.kind === 'setup') {
        // Still open now (an admin may have got a way in since it was checked): else closed, the link unused.
        if (await adminCanSignIn(tx, deps.settings)) return { ok: false, problem: 'closed' }
        const used = await useLink(tx, 'setup', link.token, now)
        if (!used.ok) return used
        if (link.personId && used.personId !== link.personId) return { ok: false, problem: 'unknown' } // (a new setup link: a restart)
        except = used.personId
        const { username, displayName } = await namesIn(tx, link.names, used.personId)
        await tx.nativeUpdate(User, { id: used.personId }, { username, displayName })
        const wayIn = await attachWayIn(tx, used.personId, link.wayIn, now)
        return { ok: true, personId: used.personId, username, role: 'admin', wayIn }
      }
      const used = await useLink(tx, link.kind, link.token, now)
      if (!used.ok) return used
      // Disabled since the link was made: as if it never was (and it is spent).
      // (As linkPerson: past the identity map, which outlives the transaction, so the caller reads the new password.)
      const person = await tx.findOne(User, { id: used.personId, disabledAt: null }, { disableIdentityMap: true })
      if (!person || (link.kind === 'reset' && link.personId && person.id !== link.personId)) return { ok: false, problem: 'unknown' }
      const role = person.role as Role
      if (link.kind === 'login') return { ok: true, personId: person.id, username: person.username, role, wayIn: {} }
      const wayIn = await attachWayIn(tx, person.id, link.wayIn, now)
      await endEverySession(tx, person.id) // (its API tokens too: a reset is recovery, whoever had the account may have made one)
      return { ok: true, personId: person.id, username: person.username, role, wayIn }
    })
  } catch (error) {
    if (!(error instanceof UniqueConstraintViolationException)) throw error
    // (Told apart outside the transaction, on a fork: PostgreSQL aborted it.)
    const typed = 'names' in link && link.names.ifTaken === 'refuse' && (await usernameTaken(em.fork(), link.names.username, except))
    if (typed) return { ok: false, problem: 'usernameTaken' }
    // Only a passkey or a login can be someone's already; any other unique key refusing it is no answer: thrown.
    if (link.kind !== 'login' && link.wayIn.kind !== 'password') return { ok: false, problem: 'wayInTaken' }
    throw error
  }
}
