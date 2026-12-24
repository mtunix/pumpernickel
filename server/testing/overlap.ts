// For tests of two requests that overlap: what makes the overlap certain, not a matter of timing.
import type { EntityManager } from '@mikro-orm/core'

/** A point n callers meet at: each waits there until the n-th has come (later ones go straight on). */
export function meeting(n: number) {
  let resolve = () => {}
  const promise = new Promise<void>((done) => (resolve = done))
  let come = 0
  return () => {
    if (++come >= n) resolve()
    return promise
  }
}

/**
 * em, but what its reads (findOne, count) answer is held back until everyone is at the meeting: both requests have read
 * before either goes on. Only for reads outside a transaction: where the database has one connection (SQLite, PGlite),
 * the other request's would wait for the transaction, and the transaction here for it.
 */
export function readsMeet(em: EntityManager, met: () => Promise<void>) {
  const held =
    <Args extends unknown[], T>(read: (...args: Args) => Promise<T>) =>
    async (...args: Args) => {
      const answer = await read(...args)
      await met()
      return answer
    }
  return Object.assign(em, { findOne: held(em.findOne.bind(em)), count: held(em.count.bind(em)) }) as EntityManager
}
