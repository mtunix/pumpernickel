// A change and its Idempotency-Key, written together: everything a request writes is one transaction, so a worker that
// ends halfway (its page was closed) has either done the change and knows its key, or neither, and the change can be
// sent again. A server has no need of it: it goes on with a request whose client is gone.
import type { EntityManager } from '@mikro-orm/core'
import { IdempotencyKey } from '../server/platform/idempotency.ts'
import type { Orm } from '../server/platform/orm.ts'
import { userEm, userOf } from '../server/platform/owner.ts'
import type { ApiAnswer } from './router.ts'
import { ContextStandIn } from './turns.ts'

type Transaction = { begin: () => Promise<void>; end: (keep: boolean) => Promise<void> }

export function transactions(orm: Orm) {
  const current = new ContextStandIn<Transaction>()

  /** The transaction of em, the request's: its own (em.transactional) become savepoints in it. */
  function transactionOn(em: EntityManager): Transaction {
    const connection = orm.em.getConnection()
    type Open = Parameters<typeof connection.commit>[0]
    let open: Open | undefined
    /**
     * Rolls back, also after a commit that failed: only that gives the connection free, which every later request waits
     * for. SQLite has mostly undone it itself by then, and says so with an error, which is none here.
     */
    const undo = (ending: Open) => connection.rollback(ending).catch(() => {})
    return {
      async begin() {
        open = await connection.begin()
        em.setTransactionContext(open)
      },
      async end(keep) {
        if (!open) return
        const ending = open
        open = undefined
        em.resetTransactionContext()
        try {
          // (Not em.commit(): it writes entities that were changed and never flushed, which a server doesn't.)
          if (keep) return await connection.commit(ending)
        } catch (error) {
          await undo(ending)
          throw error
        }
        await undo(ending)
      },
    }
  }

  /** Whether the change with this key is in the database. */
  const isMade = (em: EntityManager, key: string) =>
    userEm(orm, userOf(em))
      .count(IdempotencyKey, { key })
      .then(Boolean, () => false)

  return {
    /**
     * Answers a change with go; what it wrote is kept if it succeeded, and undone if it was refused or failed. key: its
     * Idempotency-Key.
     */
    async changing(em: EntityManager, key: string | undefined, go: () => Promise<ApiAnswer>): Promise<ApiAnswer> {
      const transaction = transactionOn(em)
      await transaction.begin()
      let answer: ApiAnswer
      try {
        answer = await current.run(transaction, go)
      } catch (error) {
        await transaction.end(false)
        throw error
      }
      try {
        await transaction.end(answer.status < 400)
      } catch (error) {
        // SQLite is done once its journal is gone, and an error in the browser's files after that is one all the same.
        if (!key || !(await isMade(em, key))) throw error
      }
      return answer
    },
    /**
     * For a wait in which others have their turns (Turns.outside): what they write must not be part of this change. So
     * what it wrote until then is kept as it is, and the rest is a transaction with the key. (The features ask
     * Open Food Facts before they write anything.)
     */
    async apart<T>(wait: () => Promise<T>): Promise<T> {
      const transaction = current.getStore()
      if (!transaction) return wait()
      await transaction.end(true)
      try {
        return await wait()
      } finally {
        await transaction.begin()
      }
    },
  }
}
