import { useRef, useState } from 'react'

/**
 * One submit at a time: while `run`'s work is still saving, another tap does nothing (a double tap on "Add" on a slow
 * connection must not log the food twice). `busy` is for disabling the button.
 */
export function useBusy() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  async function run(work: () => unknown) {
    if (running.current) return
    running.current = true
    setBusy(true)
    try {
      await work()
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return [busy, run] as const
}
