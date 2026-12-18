import type { Server } from 'node:http'

export type ShutdownOptions = {
  server: Pick<Server, 'close' | 'closeIdleConnections' | 'closeAllConnections'>
  closeDatabase: () => Promise<void>
  log?: (message: string) => void
  exit?: (code: number) => void
  // Requests under way get this long to finish; then their connections are closed.
  graceMs?: number
  // Whatever still hangs then (the database not closing): the process ends anyway, with 1.
  deadlineMs?: number
}

/**
 * The stop of a signal (SIGTERM from docker stop, SIGINT from Ctrl-C): no new connections, idle ones closed, requests
 * under way finished (up to graceMs), the database closed, then exit 0. Node as PID 1 (the container) has no default
 * action for SIGTERM, so without this docker stop waits its 10 s and kills the server. A second signal ends it at
 * once. The food import's child quits by itself when the server is gone (import-child.ts).
 */
export function createShutdown(options: ShutdownOptions) {
  const { server, closeDatabase, log = console.log, exit = (code) => process.exit(code) } = options
  const graceMs = options.graceMs ?? 5_000
  const deadlineMs = options.deadlineMs ?? 8_000 // inside docker stop's 10 s
  let stopping = false

  return (signal: string) => {
    if (stopping) {
      log(`${signal} again: stopping now.`)
      exit(1)
      return
    }
    stopping = true
    log(`${signal}: stopping (requests under way are finished first).`)
    const grace = setTimeout(() => server.closeAllConnections(), graceMs)
    const deadline = setTimeout(() => {
      log(`Not stopped after ${deadlineMs / 1000} s: stopping now.`)
      exit(1)
    }, deadlineMs)
    // A connection whose request ends after this is kept alive, not closed: it is closed once idle (else it would
    // hold the stop up until its keep-alive timeout).
    const idle = setInterval(() => server.closeIdleConnections(), 50)
    for (const timer of [grace, deadline, idle]) timer.unref()
    server.close(() => {
      clearTimeout(grace)
      clearInterval(idle)
      closeDatabase().then(
        () => {
          clearTimeout(deadline)
          log('pumpernickel stopped')
          exit(0)
        },
        (error) => {
          clearTimeout(deadline)
          log(`The database could not be closed: ${(error as Error).message}`)
          exit(1)
        },
      )
    })
    server.closeIdleConnections()
  }
}

/** Stops on SIGTERM and SIGINT. */
export function stopOnSignals(options: ShutdownOptions) {
  const shutdown = createShutdown(options)
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => shutdown(signal))
}
