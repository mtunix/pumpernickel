// A change and its Idempotency-Key, written together: everything a request writes is one transaction, so a worker that
// ends halfway (its page was closed) has either done the change and knows its key, or neither, and the change can be
// sent again. A server has no need of it: it goes on with a request whose client is gone.
import type { EntityManager } from '@mikro-orm/core'
import type { Orm } from '../server/platform/orm.ts'
import type { ApiAnswer } from './router.ts'
import { ContextStandIn } from './turns.ts'

type Transaction = { begin: () => Promise<void>; end: (keep: boolean) => Promise<void> }

export function transactions(orm: Orm) {
  const current = new ContextStandIn<Transaction>()

  /** The transaction of em, the request's: its own (em.transactional) become savepoints in it. */
  function transactionOn(em: EntityManager): Transaction {
    const connection = orm.em.getConnection()
    let open: Parameters<typeof connection.commit>[0] | undefined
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
        // (Not em.commit(): it writes entities that were changed and never flushed, which a server doesn't.)
        await (keep ? connection.commit(ending) : connection.rollback(ending))
      },
    }
  }

  return {
    /** Answers a change with go; what it wrote is kept if it succeeded, and undone if it was refused or failed. */
    async changing(em: EntityManager, go: () => Promise<ApiAnswer>): Promise<ApiAnswer> {
      const transaction = transactionOn(em)
      await transaction.begin()
      try {
        const answer = await current.run(transaction, go)
        await transaction.end(answer.status < 400)
        return answer
      } catch (error) {
        await transaction.end(false)
        throw error
      }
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
