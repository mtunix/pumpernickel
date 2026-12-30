// What the page and the worker (worker.ts) say to each other: a call by its name with one input, and its answer. A new
// one is a line in Calls and a handler in serve.ts; either side is then typed by it.
import type { Backups, Preview, Refusal } from '../client/data/backup.ts'
import type { StartProblem } from './open.ts'
import type { ApiAnswer, ApiRequest } from './router.ts'

/**
 * The calls the worker answers: input and output, as they go through postMessage. Any tab of the app may make them
 * (tabs.ts), and one whose worker went before it answered is run again by the next: each must bear that.
 */
export type Calls = {
  /** A request to the API (app.ts). */
  request: { input: ApiRequest; output: ApiAnswer }
  /**
   * Lets go of the database, once what came before is answered, so that another worker can open it. Every request
   * after it fails (ClosedError): it was not run, and may be sent to the next one (tabs.ts).
   */
  close: { input: null; output: null }
  /** Forgets old idempotency keys, except these (app.ts). */
  forgetKeys: { input: { except: string[] }; output: null }
  /** The last backup, and whether another is due (these five: backup.ts). */
  backupState: { input: null; output: Awaited<ReturnType<Backups['state']>> }
  /** The backup file, when it was made and whose it is; backupKept takes these two once the person has the file. */
  backup: { input: null; output: { file: Blob; madeAt: string; person: string } }
  backupKept: { input: { madeAt: string; person: string }; output: null }
  /** Checks a file without changing anything: what is in it and here, or why it can't be restored. */
  lookAtBackup: { input: Blob; output: Preview | Refusal }
  /** Replaces the database by the file's; when it can't, it is as it was. id: a new one for each restore, by which one run twice is done once. */
  restoreBackup: { input: { file: Blob; id: string }; output: Refusal | null }
}

/** Where a start is: SQLite is loaded, the database's files are opened, its tables are brought up to date. */
export type Progress = 'loading' | 'opening' | 'updating'

type Name = keyof Calls
export type Handlers = { [N in Name]: (input: Calls[N]['input']) => Promise<Calls[N]['output']> }

export type Failure = { name: string; message: string; problem?: StartProblem }
/** alive: answered at once by a worker that runs, whatever it is doing or waiting for (not one of Calls: no handler has it). */
type Question = { id: number; call: Name | 'alive'; input: unknown }
type Reply = { id: number; output: unknown } | { id: number; failure: Failure } | { progress: Progress } | { started: true } | { startFailed: Failure }

/** A Worker, the worker's own global scope or a MessagePort. */
export type Port = { postMessage: (message: unknown) => void; onmessage: ((event: MessageEvent) => unknown) | null }

/** Why the worker didn't start, or a call failed; problem: said of a start (open.ts). */
export type StartError = Error & { problem?: StartProblem }

export const failureOf = (error: unknown): Failure => ({
  name: (error as Error)?.name ?? 'Error',
  message: (error as Error)?.message ?? String(error),
  problem: (error as { problem?: StartProblem })?.problem,
})
export const errorOf = ({ name, message, problem }: Failure): StartError => Object.assign(new Error(message), { name, problem })

/** The worker's side: start makes the handlers, saying how far it is; calls that come before they are there wait. */
export function answerCalls(port: Port, start: (progress: (step: Progress) => void) => Promise<Handlers>) {
  const reply = (message: Reply) => port.postMessage(message)
  const handlers = start((progress) => reply({ progress }))
  port.onmessage = async ({ data }: MessageEvent<Question>) => {
    const { id, call, input } = data
    if (call === 'alive') return reply({ id, output: null })
    try {
      const handler = (await handlers)[call] as (input: unknown) => Promise<unknown>
      reply({ id, output: await handler(input) })
    } catch (error) {
      reply({ id, failure: failureOf(error) })
    }
  }
  handlers.then(
    () => reply({ started: true }),
    (error) => reply({ startFailed: failureOf(error) }),
  )
}

/**
 * The page's side: call asks the worker; started is fulfilled once it answers calls, or rejected with why it can't
 * (StartError); onProgress hears how far it is. stop fails every call under way and to come: for a worker that is gone.
 */
export function callsTo(port: Port, onProgress: (step: Progress) => void = () => {}) {
  const waiting = new Map<number, { resolve: (output: never) => void; reject: (error: Error) => void }>()
  let next = 1
  let stopped: Error | undefined
  let settle!: { resolve: () => void; reject: (error: Error) => void }
  const started = new Promise<void>((resolve, reject) => (settle = { resolve, reject }))
  started.catch(() => {}) // (whoever wants to know asks started)

  function stop(error: Error) {
    stopped ??= error
    settle.reject(error)
    for (const { reject } of waiting.values()) reject(error)
    waiting.clear()
  }
  port.onmessage = ({ data }: MessageEvent<Reply>) => {
    if ('progress' in data) return onProgress(data.progress)
    if ('started' in data) return settle.resolve()
    if ('startFailed' in data) return stop(errorOf(data.startFailed))
    const call = waiting.get(data.id)
    waiting.delete(data.id)
    if ('failure' in data) call?.reject(errorOf(data.failure))
    else call?.resolve(data.output as never)
  }
  const ask = <T>(call: Question['call'], input: unknown) =>
    new Promise<T>((resolve, reject) => {
      if (stopped) return reject(stopped)
      const id = next++
      waiting.set(id, { resolve, reject })
      port.postMessage({ id, call, input } satisfies Question)
    })
  return {
    started,
    stop,
    call: <N extends Name>(name: N, input: Calls[N]['input']) => ask<Calls[N]['output']>(name, input),
    /** Fulfilled once the worker says that it runs; never, while the browser holds back what it says. */
    alive: () => ask<null>('alive', null),
  }
}
