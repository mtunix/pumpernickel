import { useRef } from 'react'
import { api } from './api.ts'

/**
 * Requests that must arrive in the order they were made in: each is sent once the one before is answered (refused or
 * not). For changes that build on each other, as quick taps on one thing do: side by side, the first could arrive last
 * and undo the second.
 */
export function useInTurn() {
  const last = useRef<Promise<unknown>>(Promise.resolve())
  return function inTurn<Answer>(send: () => Promise<Answer>): Promise<Answer> {
    const request = last.current.then(send)
    last.current = request.catch(() => {})
    return request
  }
}

/**
 * The changes of a page's rows in turn (useInTurn), each row by its url, and what deletes one. A change made while its
 * row is being deleted (typed in a second field just before the tap on Delete, and waiting for the first field's save)
 * is not sent if the deletion goes through: it would be refused, there is no such thing by then. One made after that is
 * another row's: SQLite gives a new row the id, and so the url, of the last one deleted.
 */
export function useChangesInTurn() {
  const inTurn = useInTurn()
  const deletions = useRef(new Map<string, { done: boolean }>()) // on their way, by url
  return {
    change: <Answer>(url: string, send: () => Promise<Answer>) => {
      const deletion = deletions.current.get(url)
      return inTurn(async () => (deletion?.done ? undefined : send()))
    },
    /** query: what the delete's address says besides ("?unused=1"). */
    remove: (url: string, query = '') => {
      const deletion = { done: false }
      deletions.current.set(url, deletion)
      return inTurn(async () => {
        try {
          await api.delete(url + query)
          deletion.done = true
        } finally {
          if (deletions.current.get(url) === deletion) deletions.current.delete(url)
        }
      })
    },
  }
}
