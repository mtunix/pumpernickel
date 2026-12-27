import { useReducer, useRef } from 'react'

/**
 * One submit at a time: while `run`'s work is still saving, another tap does nothing (a double tap on "Add" on a slow
 * connection must not log the food twice). `busy` is for disabling the button.
 */
export function useBusy() {
  const [busy, run] = useBusyEach()
  return [busy(''), (work: () => unknown) => run('', work)] as const
}

/**
 * The same for things that are each saved on their own (a "+" per food, "Copy" per meal): `run(key, work)` ignores only
 * another tap on what is on its way under that key, and `busy(key)` says whether it is.
 */
export function useBusyEach() {
  const running = useRef(new Set<string>())
  const [, render] = useReducer((renders: number) => renders + 1, 0)
  async function run(key: string, work: () => unknown) {
    if (running.current.has(key)) return
    running.current.add(key)
    render()
    try {
      await work()
    } finally {
      running.current.delete(key)
      render()
    }
  }
  return [(key: string) => running.current.has(key), run] as const
}
