import { useRef } from 'react'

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
