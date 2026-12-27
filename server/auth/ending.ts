// Ending what lets a person in: every session, open link and API token of theirs at once, and the delete of an account.
import type { EntityManager } from '@mikro-orm/core'
import { User, type UserRow } from '../platform/users.ts'
import { ApiToken, Invite, Session } from './entities.ts'

const day = 86_400_000
/** How long a deleted person's account and data are kept, so that an admin can undo it. */
export const keepDeletedMs = 30 * day

/**
 * Ends every session of the person, on every device (a device on which they were active has nobody active from its
 * next request on: sessions.ts resolveRequest), their sign-in and reset links that weren't used, and their API tokens
 * (api-tokens.ts: enabling them again brings none back). Disabling, deleting and a reset link do it; a password change
 * doesn't (auth.routes.ts). Returns how many sessions ended.
 */
export async function endEverySession(em: EntityManager, personId: string) {
  await em.nativeDelete(Invite, { personId, kind: { $in: ['login', 'reset'] }, usedAt: null })
  await em.nativeDelete(ApiToken, { personId })
  return em.nativeDelete(Session, { personId })
}

/** The person's account deleted at now: disabled (since now, unless before), removed after keepDeletedMs. */
export async function markDeleted(em: EntityManager, user: UserRow, now: Date) {
  const deleteAfter = new Date(now.getTime() + keepDeletedMs).toISOString()
  await em.nativeUpdate(User, { id: user.id }, { disabledAt: user.disabledAt ?? now.toISOString(), deleteAfter })
  await endEverySession(em, user.id)
}
