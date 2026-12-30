// A browser with several tabs of the app, for tabs.test.ts and unanswered.test.ts: its Web Locks and its
// BroadcastChannel, as far as standalone/ uses them, and one database that only one worker at a time can have.
import { ClosedError } from '../app.ts'
import { answerCalls, type Handlers, type Port } from '../calls.ts'
import { CannotStart, type StartProblem } from '../open.ts'
import type { ApiAnswer, ApiRequest } from '../router.ts'
import { acrossTabs, type TabsOptions, type TabState } from '../tabs.ts'

const soon = (work: () => void) => void setTimeout(work)

/** Two ends that hear each other, as a page and its worker; through holds back what goes to the worker while that is stopped. */
function portPair(through: (deliver: () => void) => void): [Port, Port] {
  const make = (other: () => Port, pass: (deliver: () => void) => void): Port => ({
    onmessage: null,
    postMessage: (message) => {
      const data = structuredClone(message)
      soon(() => pass(() => other().onmessage?.({ data } as MessageEvent)))
    },
  })
  const page: Port = make(() => worker, through)
  const worker: Port = make(
    () => page,
    (deliver) => deliver(),
  )
  return [page, worker]
}

export function fakeBrowser() {
  const held = new Map<string, { done: Promise<unknown> }>()
  const queue: { name: string; grant: () => void }[] = []
  const locks = {
    request: (name: string, { signal }: { signal?: AbortSignal }, work: () => unknown) =>
      new Promise((resolve, reject) => {
        const entry = {
          name,
          grant: () => {
            const done = Promise.resolve(work()).finally(() => {
              held.delete(name)
              const at = queue.findIndex((next) => next.name === name)
              if (at >= 0) soon(queue.splice(at, 1)[0].grant)
            })
            held.set(name, { done })
            done.then(resolve, reject)
          },
        }
        signal?.addEventListener('abort', () => {
          const at = queue.indexOf(entry)
          if (at < 0) return
          queue.splice(at, 1)
          reject(new DOMException('Aborted', 'AbortError'))
        })
        if (held.has(name) || queue.some((other) => other.name === name)) queue.push(entry)
        else entry.grant()
      }),
  } as unknown as LockManager

  type Channel = { onmessage: ((event: MessageEvent) => unknown) | null; asleep?: (() => void)[] }
  const channels = new Set<Channel>()
  const openChannel = () => {
    const channel: Channel & { postMessage: (message: unknown) => void } = {
      onmessage: null,
      postMessage: (message) => {
        const data = structuredClone(message)
        for (const other of channels) {
          if (other === channel) continue
          const deliver = () => channels.has(other) && other.onmessage?.({ data } as MessageEvent)
          soon(() => (other.asleep ? other.asleep.push(deliver) : deliver()))
        }
      },
    }
    channels.add(channel)
    return channel
  }

  /** The database: the changes made, by their key; who has it; and a hold on what a worker is doing. */
  const database = { made: [] as string[], keys: new Set<string>(), holders: 0, most: 0, hold: undefined as Promise<void> | undefined }

  /** Opens a tab; its close is the browser's: no word to anyone, the worker gone with what it was doing. */
  function openTab({ build = 1, problem, ...options }: Partial<TabsOptions> & { problem?: StartProblem } = {}) {
    const states: TabState[] = []
    const channel = openChannel()
    let gone = false
    let worker: { terminate: () => void } | undefined
    const releases: (() => void)[] = []
    let hidden = false
    let stopped: (() => void)[] | undefined
    const startWorker = () => {
      const [page, port] = portPair((deliver) => (stopped ? stopped.push(deliver) : deliver()))
      let closed = false
      let has = false
      const terminate = () => {
        if (has) database.holders--
        has = false
        closed = true
        page.onmessage = null
        port.onmessage = null
      }
      answerCalls(port, async (progress): Promise<Handlers> => {
        progress('opening')
        await new Promise((resolve) => setTimeout(resolve, 5))
        if (problem) throw new CannotStart(problem)
        database.holders++
        database.most = Math.max(database.most, database.holders)
        has = true
        return {
          request: async (request: ApiRequest): Promise<ApiAnswer> => {
            await database.hold
            if (closed) throw new ClosedError()
            const key = request.headers['idempotency-key']
            if (request.method !== 'GET' && !database.keys.has(key)) {
              database.keys.add(key)
              database.made.push(key)
            }
            return { status: 200, headers: {}, body: request.method === 'GET' ? JSON.stringify(database.made) : key }
          },
          close: async () => {
            closed = true
            return null
          },
        } as Partial<Handlers> as Handlers
      })
      worker = { terminate }
      return { port: page, terminate }
    }
    const tabs = acrossTabs({
      build,
      startWorker,
      channel,
      silentMs: 60,
      askAgainMs: 10,
      stoppedMs: 30,
      hidden: () => hidden,
      onState: (state) => states.push(state),
      // The browser gives a lock back when its tab goes, whatever the tab's own code still waits for.
      locks: {
        request: ((name: string, lockOptions: LockOptions, work: () => Promise<unknown>) =>
          locks.request(name, lockOptions, () =>
            gone ? undefined : Promise.race([work(), new Promise<void>((resolve) => releases.push(resolve))]),
          )) as LockManager['request'],
      },
      ...options,
    })
    return {
      ...tabs,
      states,
      /** The page goes: what it held is free, what its worker was doing is not finished. */
      close: () => {
        gone = true
        channels.delete(channel)
        worker?.terminate()
        tabs.leave().catch(() => {})
        for (const release of releases) release()
      },
      /** The tab is put to sleep: it keeps what it has, and hears what was said only once the answer is called. */
      sleep: () => {
        channel.asleep = []
        return () => {
          const heard = channel.asleep!
          channel.asleep = undefined
          for (const deliver of heard) deliver()
        }
      },
      /** Another tab is in front of it, or (false) it is in front again. */
      hide: (now = true) => void (hidden = now),
      /** The browser stops its worker, and the page goes on (Firefox on Android, for a tab in the background), until the answer is called. */
      stopWorker: () => {
        stopped = []
        return () => {
          const heard = stopped!
          stopped = undefined
          for (const deliver of heard) deliver()
        }
      },
      /** A change by its key; or without one, the changes made so far. */
      ask: async (key?: string) =>
        (await tabs.call('request', { method: key ? 'PUT' : 'GET', url: '/api/x', headers: key ? { 'idempotency-key': key } : {} })).body,
    }
  }
  return { openTab, database, locks }
}
