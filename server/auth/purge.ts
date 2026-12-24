// Removing deleted accounts (docs/reference/accounts.md, "Accounts and sign-in"): at start and then once a day, every
// person whose delete_after has passed (30 days after an admin, or they themselves, deleted the account: people.ts) is
// removed, and with them every row of theirs, in every table (ON DELETE CASCADE from users: isolation.test.ts shows
// it), their sessions, links and API tokens; links they made for others stay, without their maker. The log says how
// many accounts went, never whose: the delete itself was logged with the username when an admin (or the person) made
// it; this runs by itself. Ended sessions and old links are pruned by sessions.ts (once an hour).
import type { Orm } from '../platform/orm.ts'
import { User } from '../platform/users.ts'

const day = 86_400_000

/** Removes the accounts (and all their data) whose delete_after is now or before; returns how many went. */
export async function purgeDeletedAccounts(orm: Orm, now = new Date()) {
  const em = orm.em.fork()
  const at = now.toISOString()
  const due = await em.find(User, { deleteAfter: { $lte: at }, disabledAt: { $ne: null } }, { fields: ['id'] })
  let removed = 0
  // One at a time, the condition again in the delete itself: an undo between the look and the delete wins.
  for (const { id } of due) removed += await em.nativeDelete(User, { id, deleteAfter: { $lte: at }, disabledAt: { $ne: null } })
  return removed
}

/** Purges now, then once a day; log hears how many accounts went (when any did). Returns a function that stops it. */
export function startPurgingDeletedAccounts(orm: Orm, log: (message: string) => void = console.log) {
  const purge = () =>
    purgeDeletedAccounts(orm).then(
      (removed) => {
        if (removed) log(`Removed ${removed === 1 ? '1 deleted account' : `${removed} deleted accounts`} and all their data (30 days after the delete).`)
      },
      (error) => log(`Removing deleted accounts failed: ${(error as Error).message}`),
    )
  void purge()
  const timer = setInterval(() => void purge(), day)
  timer.unref()
  return () => clearInterval(timer)
}
