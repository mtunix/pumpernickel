// The app in several tabs (or windows) of one browser. The database's files can be open once, so one tab, the owner,
// has the worker, and the others ask it over a BroadcastChannel. Who the owner is, a Web Lock says: every tab asks for
// it, one gets it, and the next one the moment that tab closes. A call that was not answered is sent again to the next
// owner, so every call must bear being run twice (a change of the API has its Idempotency-Key).
//
// Two builds of the app can be open at once: a tab from before an update, and one from after it. They don't answer each
// other: the older one lets go of the database as soon as it hears of the newer one, and asks to be loaded anew. So the
// newer one can bring the tables up to date, and no old code writes to them (nor opens them later: database.ts).
//
// A browser may cut a page in the background off from its worker: Firefox on Android holds back what the worker of a tab
// that isn't in front says to its page, while that page still hears the other tabs. So the owner's page speaks for its
// worker only once it has heard from it; and when it doesn't, a hidden page ends the worker and gives the database to the
// tab that asks.
//
// What every build says and understands, and so must never change: messages are { build, from, type, … }, `who` asks for
// the owner, and a message with a higher build than one's own means "you are outdated".
import type { StartProblem } from './open.ts'
import { type Calls, callsTo, type Failure, type Port, type Progress, errorOf, failureOf } from './calls.ts'
import { names } from './names.ts'

export type TabState =
  /** The database is being opened, here or in the tab that has it; step: how far that is. */
  | { at: 'starting'; step?: Progress }
  | { at: 'ready' }
  /** Another tab has the database and says nothing (its phone or browser has put it, or its worker, to sleep). It may wake up again. */
  | { at: 'silent' }
  /** A newer version of the app has the database. For good: this tab has to be loaded anew. */
  | { at: 'outdated' }
  /** The database can't be opened here. For good. */
  | { at: 'cannotStart'; problem: StartProblem; error: Error }

type Name = keyof Calls
/** Calls a tab makes; letting go of the database is this file's. */
type Shared = Exclude<Name, 'close'>

type Message = { build: number; from: string } & (
  | { type: 'who' }
  /** The sender has the database (as: its name for as long as it does), or is opening it (step). */
  | { type: 'owner'; as: string; ready: boolean; step?: Progress }
  | { type: 'call'; to: string; id: number; name: Shared; input: unknown }
  | { type: 'answer'; to: string; id: number; output?: unknown; failure?: Failure }
)

export type TabsOptions = {
  /** When this build of the app was made: a higher number is a newer one. */
  build: number
  startWorker: () => { port: Port; terminate: () => void; failed?: (tell: (error: Error) => void) => void }
  onState?: (state: TabState) => void
  /** This tab has the database now, and answers for it. */
  onOwner?: () => void
  /** The browser's; a test's own. Without locks (a browser too old, a page not on https) every tab is on its own. */
  locks?: Pick<LockManager, 'request'>
  channel?: Pick<BroadcastChannel, 'postMessage' | 'onmessage'>
  id?: string
  /** After this long without a word from the owner while something is asked of it, it counts as silent. */
  silentMs?: number
  askAgainMs?: number
  /** A worker that isn't heard for this long after it was asked counts as cut off from its page. */
  cutOffMs?: number
  /** Whether the page is in the background: only then a browser cuts it off from its worker. */
  hidden?: () => boolean
}

/** Held by the tab that has the database's files open. */
export const lockName = `${names}database`
const channelName = `${names}database`

export function acrossTabs({
  build,
  startWorker,
  onState = () => {},
  onOwner = () => {},
  locks = globalThis.navigator?.locks,
  channel = new BroadcastChannel(channelName),
  id: me = crypto.randomUUID(),
  silentMs = 6000,
  askAgainMs = 1000,
  cutOffMs = 2000,
  hidden = () => globalThis.document?.visibilityState === 'hidden',
}: TabsOptions) {
  type Waiting = { name: Shared; input: unknown; resolve: (output: never) => void; reject: (error: Error) => void }
  /** What this tab asked and has no answer to, in the order it was asked. */
  const waiting = new Map<number, Waiting>()
  let next = 1
  let state: TabState = { at: 'starting' }
  /** The worker, in the tab that has it. */
  let mine: { as: string; calls: ReturnType<typeof callsTo>; letGo: () => Promise<void>; ready: boolean; step?: Progress } | undefined
  /** The same worker for as long as it is there, so also while it lets go of the database; askedAt: when it was asked whether it runs, and hasn't said so yet. */
  let held: { calls: ReturnType<typeof callsTo>; closing: () => boolean; end: () => void; askedAt?: number } | undefined
  /** Who has it otherwise (as), once they said so and answer calls. */
  let owner: string | undefined
  let asking: AbortController | undefined

  /** For good: nothing more is asked or answered here. */
  const over = () => state.at === 'outdated' || state.at === 'cannotStart'
  function become(next: TabState) {
    if (over()) return
    const same = state.at === next.at && (state as { step?: Progress }).step === (next as { step?: Progress }).step
    state = next
    if (!same) onState(state)
  }
  type Said = Message extends infer M ? (M extends Message ? Omit<M, 'build' | 'from'> : never) : never
  const say = (message: Said) => channel.postMessage({ ...message, build, from: me })
  const sayOwner = () => mine && say({ type: 'owner', as: mine.as, ready: mine.ready, step: mine.step })

  /** Gives a call to the worker here, or to the tab that has it; until one of them is ready it waits (passAll). */
  function pass(id: number) {
    const call = waiting.get(id)
    if (!call || over()) return
    if (!mine) return void (owner && say({ type: 'call', to: owner, id, name: call.name, input: call.input }))
    if (!mine.ready) return
    mine.calls.call(call.name, call.input as never).then(
      (output) => settle(id, output),
      (error) => settle(id, undefined, error),
    )
  }
  const passAll = () => [...waiting.keys()].forEach(pass)

  function settle(id: number, output: unknown, error?: Error) {
    const call = waiting.get(id)
    // (Not run, as the database was let go of before: it waits for the next owner.)
    if (!call || error?.name === 'ClosedError') return
    waiting.delete(id)
    if (error) call.reject(error)
    else call.resolve(output as never)
  }

  /** Runs with the lock held: this tab has the database until it lets go of it, or can't open it. */
  async function own() {
    if (over()) return
    let release!: () => void
    const released = new Promise<void>((resolve) => (release = resolve))
    const worker = startWorker()
    const calls = callsTo(worker.port, (step) => {
      if (!mine || mine.calls !== calls) return
      mine.step = step
      become({ at: 'starting', step })
      sayOwner()
    })
    // (Once it answers calls, an error nobody caught there ends nothing.)
    worker.failed?.((error) => (mine?.calls === calls && mine.ready ? console.error('In the worker:', error) : calls.stop(error)))
    let closing: Promise<void> | undefined
    const letGo = () =>
      (closing ??= (async () => {
        if (mine?.calls === calls) mine = undefined
        await calls.call('close', null).catch(() => {})
        end()
      })())
    /** Ends the worker, whatever it is doing: what it has not answered was not run, or is run again by its key. */
    const end = () => {
      closing ??= Promise.resolve()
      if (mine?.calls === calls) mine = undefined
      if (held?.calls === calls) held = undefined
      worker.terminate()
      calls.stop(Object.assign(new Error('The worker was ended.'), { name: 'ClosedError' }))
      release()
    }
    held = { calls, closing: () => !!closing, end }
    mine = { as: crypto.randomUUID(), calls, letGo, ready: false }
    owner = undefined
    become({ at: 'starting' })
    sayOwner()
    calls.started.then(
      () => {
        if (mine?.calls !== calls) return
        Object.assign(mine, { ready: true, step: undefined })
        become({ at: 'ready' })
        sayOwner()
        passAll()
        onOwner()
      },
      (error) => {
        if (closing) return
        // (The next tab tries for itself: what fails here may work there.)
        become({ at: 'cannotStart', problem: error.problem ?? 'other', error })
        end()
      },
    )
    await released
  }

  function askForLock() {
    if (over()) return
    if (!locks) return void own()
    asking = new AbortController()
    locks.request(lockName, { signal: asking.signal }, own).catch((error) => {
      // (Where locks are refused, the app still works in one tab.)
      if (error?.name !== 'AbortError') void own()
    })
    say({ type: 'who' })
  }

  /** Starts anew without the database: asks for the lock, and who has it. */
  function askAnew() {
    owner = undefined
    askedAt = undefined
    become({ at: 'starting' })
    askForLock()
  }

  /**
   * Another tab waits for the worker here: says that this tab has the database once the worker says that it runs. One
   * that isn't heard for cutOffMs is ended if the page is hidden, and the other tab gets the database: the browser holds
   * back what it says, and nobody knows for how long. What it did meanwhile is known by its key. (By the clock, at the other tab's next question: this page's timers are
   * stopped as well.) In sight a worker is only busy, and ending it would undo what the person waits for.
   */
  function askWorker() {
    const asked = held
    if (!asked) return
    if (asked.askedAt === undefined) {
      asked.askedAt = Date.now()
      asked.calls.alive().then(
        () => {
          asked.askedAt = undefined
          sayOwner()
        },
        () => {}, // (ended meanwhile)
      )
    } else if (hidden() && Date.now() - asked.askedAt >= cutOffMs) {
      const leaving = asked.closing()
      asked.end()
      if (!leaving) askAnew()
    }
  }

  /** A newer build is open: nothing of this one's reaches the database any more. What waits is sent by the next page (unanswered.ts). */
  function giveWay() {
    become({ at: 'outdated' })
    asking?.abort()
    void mine?.letGo()
  }

  /** Answers a call of another tab; silently not at all when it was not run (that tab asks the next owner). */
  async function answer(from: string, { id, name, input }: { id: number; name: Shared; input: unknown }) {
    try {
      const output = await mine!.calls.call(name, input as never)
      say({ type: 'answer', to: from, id, output })
    } catch (error) {
      if ((error as Error).name !== 'ClosedError' && !over()) say({ type: 'answer', to: from, id, failure: failureOf(error) })
    }
  }

  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (typeof data?.build !== 'number') return
    // (Also of an outdated tab: it would never hear that its worker has let go of the database.)
    if (data.build >= build && (data.type === 'who' || data.type === 'call')) askWorker()
    if (over()) return
    if (data.build > build) return giveWay()
    if (data.type === 'who') {
      // (While it starts, its code may still be on its way: the page speaks for it.)
      if (data.build < build || (mine && !mine.ready)) sayOwner()
      return
    }
    if (data.build < build) return // (it has heard of this build by now, and gives way)
    if (data.type === 'call') return void (mine && data.to === mine.as && answer(data.from, data))
    if (mine) return
    if (data.type === 'owner') {
      askedAt = undefined
      become(data.ready ? { at: 'ready' } : { at: 'starting', step: data.step })
      if (!data.ready || data.as === owner) return
      owner = data.as
      passAll()
    } else if (data.to === me) {
      settle(data.id, data.output, data.failure && errorOf(data.failure))
    }
  }

  // Asks after the owner while something waits for it. It answers at once, however long the call takes (askWorker).
  let askedAt: number | undefined // the first time it was asked since it last said something
  const timer = setInterval(() => {
    if (mine || over() || (!waiting.size && state.at === 'ready')) return
    askedAt ??= Date.now()
    if (Date.now() - askedAt >= silentMs) become({ at: 'silent' })
    say({ type: 'who' })
  }, askAgainMs)
  ;(timer as { unref?: () => void }).unref?.() // (Node, in the tests)

  askForLock()

  return {
    /** Asks the worker, wherever it is. No answer comes where the app can't start or is outdated: its page is covered then. */
    call: <N extends Shared>(name: N, input: Calls[N]['input']) =>
      new Promise<Calls[N]['output']>((resolve, reject) => {
        const id = next++
        waiting.set(id, { name, input, resolve, reject })
        pass(id)
      }),
    state: () => state,
    /** The page is being left (pagehide): lets go of the database, so that another tab can have it at once. */
    leave: () => {
      asking?.abort()
      return mine?.letGo() ?? Promise.resolve()
    },
    /** The page is shown again as it was left (pageshow, persisted): what waited goes on. */
    comeBack: askAnew,
  }
}
