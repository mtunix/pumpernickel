// The offline write queue: the common changes (logging food, weigh-ins, sets, activities, …) are kept on the phone
// when there is no connection and sent later, in order. Each carries an Idempotency-Key, so a resend after a lost
// answer is not stored twice (server/idempotency.ts). Entries created offline get temporary (negative) ids; the
// server's answer maps them to the real ones, and later changes to them are sent with the real id.
import * as idb from './idb.ts'
import { HttpError, isNetworkError, json, send } from './http.ts'
import { getStatus, notifySynced, setStatus } from './status.ts'

export type Method = 'POST' | 'PUT' | 'DELETE'

export type QueuedWrite = {
  seq: number // order of sending
  method: Method
  url: string
  body?: unknown
  key: string // Idempotency-Key
  label: string // what it was, for the status bar
  createdAt: string
  optimistic?: unknown // what the app shows until it is sent (with temporary ids)
  tempIds: number[] // the temporary ids in optimistic, in the order the server's answer has the real ones
  error?: string // the server refused it; the queue waits until it is discarded or retried
}

/** The writes that can wait for a connection, with what the status bar calls them. Everything else needs the network. */
const queueable: { methods: Method[]; path: RegExp; label: string }[] = [
  { methods: ['POST'], path: /^\/api\/days\/[\d-]+\/diary$/, label: 'Log food' },
  { methods: ['POST'], path: /^\/api\/days\/[\d-]+\/diary\/combo$/, label: 'Log combo' },
  { methods: ['PUT'], path: /^\/api\/diary\/-?\d+$/, label: 'Change entry' },
  { methods: ['DELETE'], path: /^\/api\/diary\/-?\d+$/, label: 'Delete entry' },
  { methods: ['PUT'], path: /^\/api\/days\/[\d-]+\/status$/, label: 'Day complete' },
  { methods: ['PUT', 'DELETE'], path: /^\/api\/weights\/[\d-]+$/, label: 'Weigh-in' },
  { methods: ['PUT', 'DELETE'], path: /^\/api\/waist\/[\d-]+$/, label: 'Waist' },
  { methods: ['POST'], path: /^\/api\/days\/[\d-]+\/activities$/, label: 'Add activity' },
  { methods: ['DELETE'], path: /^\/api\/activities\/-?\d+$/, label: 'Delete activity' },
  { methods: ['PUT', 'DELETE'], path: /^\/api\/days\/[\d-]+\/training-minutes\/[^/]+$/, label: 'Training minutes' },
  { methods: ['PUT', 'DELETE'], path: /^\/api\/days\/[\d-]+\/exercises\/\d+(\/skip|\/sets\/\d+)?$/, label: 'Sets' },
  { methods: ['PUT'], path: /^\/api\/days\/[\d-]+\/note$/, label: 'Day note' },
]

const ruleFor = (method: string, url: string) => queueable.find((rule) => rule.methods.includes(method as Method) && rule.path.test(url))

export const isQueueable = (method: string, url: string) => ruleFor(method, url) !== undefined

function labelOf(method: Method, url: string, optimistic: unknown) {
  const name = (optimistic as { name?: unknown } | undefined)?.name
  const date = url.match(/\d{4}-\d{2}-\d{2}/)?.[0]
  return [ruleFor(method, url)?.label, typeof name === 'string' ? `“${name}”` : null, date].filter(Boolean).join(' · ')
}

let items: QueuedWrite[] = []
const ids = new Map<number, number>() // temporary → real
let loading: Promise<void> | undefined
let flushing: Promise<void> | undefined
let flushAgain = false // asked to send while sending: go round once more (the connection may be back)

/** IndexedDB can be missing or refuse (private mode); the queue then lives only as long as the page. */
async function persist(work: () => Promise<unknown>) {
  try {
    await work()
  } catch (error) {
    console.warn('offline queue: could not save on the phone', error)
  }
}

async function load() {
  try {
    items = (await idb.getAll<QueuedWrite>('queue')).sort((a, b) => a.seq - b.seq)
    const month = new Date(Date.now() - 30 * 86_400_000).toISOString()
    for (const { temp, real, at } of await idb.getAll<{ temp: number; real: number; at: string }>('ids')) {
      if (at < month) await idb.remove('ids', temp) // nothing refers to them any more
      else ids.set(temp, real)
    }
  } catch (error) {
    console.warn('offline queue: could not read the saved changes', error)
  }
  publish()
}

const ready = () => (loading ??= load())

/** Resolves once the saved queue is read (after a reload the pages must wait for it to show the waiting changes). */
export const queueLoaded = ready

function publish() {
  const failed = items.find((item) => item.error)
  setStatus({ pending: items.length, failed: failed ? { seq: failed.seq, label: failed.label, error: failed.error! } : null })
}

/** The writes not sent yet, oldest first (the pages show them on top of what the server has). */
export const pendingWrites = (): readonly QueuedWrite[] => items

/** The real id of an entry created offline once it is known, else the id itself. */
export const realId = (id: number) => ids.get(id) ?? id

const tempIdPattern = /\/(-\d+)(?=\/|$|\?)/g

/** The url with the temporary ids that are known by now replaced with the real ones. */
export function resolveUrl(url: string) {
  return url.replace(tempIdPattern, (part, id: string) => (ids.has(Number(id)) ? `/${ids.get(Number(id))}` : part))
}

const tempIdsIn = (url: string) => [...url.matchAll(tempIdPattern)].map((match) => Number(match[1]))

let counter = 0
/** A new temporary id: negative, so it never clashes with the server's. */
export function tempId() {
  return -(Date.now() * 100 + (counter++ % 100))
}

function newKey() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** The temporary ids in an optimistic answer: { id } or { entries: [{ id }] }. */
function tempIdsOf(optimistic: unknown): number[] {
  const value = optimistic as { id?: unknown; entries?: { id?: unknown }[] } | undefined
  const found = value?.entries ? value.entries.map((entry) => entry.id) : [value?.id]
  return found.filter((id): id is number => typeof id === 'number' && id < 0)
}

/** The real ids in the server's answer, in the same shape. */
function realIdsOf(answer: unknown): number[] {
  const value = answer as { id?: unknown; entries?: { id?: unknown }[] } | undefined
  const found = value?.entries ? value.entries.map((entry) => entry.id) : [value?.id]
  return found.filter((id): id is number => typeof id === 'number')
}

/**
 * Sends a write now when nothing is waiting and there is a connection; otherwise (or when it fails for lack of a
 * network) queues it and answers `optimistic`. A refusal by the server is thrown as an HttpError, as before.
 */
export async function write<T>(method: Method, url: string, body?: unknown, options: { optimistic?: T } = {}): Promise<T> {
  // One write at a time: one sent while an earlier one is still on its way could overtake it (and if the earlier one
  // then fails for lack of a network, it would be queued and sent after it), e.g. "day complete" on, off.
  const earlier = writing
  let done = () => {}
  writing = new Promise<void>((resolve) => (done = resolve))
  try {
    await earlier
    return await writeNow(method, url, body, options)
  } finally {
    done()
  }
}

let writing: Promise<void> = Promise.resolve()

async function writeNow<T>(method: Method, url: string, body: unknown, options: { optimistic?: T }): Promise<T> {
  await ready()
  url = resolveUrl(url)
  const key = newKey()
  if (!items.length && !tempIdsIn(url).length && navigator.onLine !== false) {
    try {
      const answer = await json<T>(await send(method, url, body, key))
      setStatus({ online: true })
      return answer
    } catch (error) {
      if (!isNetworkError(error)) throw error
      setStatus({ online: false })
    }
  }
  const seq = Math.max(0, ...items.map((item) => item.seq)) + 1
  const item: QueuedWrite = {
    seq,
    method,
    url,
    body,
    key,
    label: labelOf(method, url, options.optimistic),
    createdAt: new Date().toISOString(),
    optimistic: options.optimistic,
    tempIds: tempIdsOf(options.optimistic),
  }
  items = [...items, item]
  await persist(() => idb.put('queue', item))
  publish()
  void flush()
  return options.optimistic as T
}

async function forget(gone: QueuedWrite[]) {
  items = items.filter((item) => !gone.includes(item))
  for (const item of gone) await persist(() => idb.remove('queue', item.seq))
  publish()
}

async function replaceItem(item: QueuedWrite, changed: QueuedWrite) {
  items = items.map((i) => (i === item ? changed : i))
  await persist(() => idb.put('queue', changed))
  publish()
}

/** Sends the queued writes in order until one fails; a network failure leaves it for the next try. */
export function flush(): Promise<void> {
  if (flushing) {
    flushAgain = true
    return flushing
  }
  flushing = (async () => {
    do {
      flushAgain = false
      await sendQueued()
    } while (flushAgain)
  })().finally(() => (flushing = undefined))
  return flushing
}

async function sendQueued() {
  await ready()
  let sent = 0
  try {
    while (items.length && !items[0].error) {
      const item = items[0]
      setStatus({ syncing: true })
      const url = resolveUrl(item.url)
      if (tempIdsIn(url).length) {
        await replaceItem(item, { ...item, error: 'It changes an entry that was never saved.' })
        break
      }
      try {
        const answer = await json(await send(item.method, url, item.body, item.key))
        setStatus({ online: true })
        const real = realIdsOf(answer)
        for (const [i, temp] of item.tempIds.entries()) {
          if (real[i] === undefined) continue
          ids.set(temp, real[i])
          await persist(() => idb.put('ids', { temp, real: real[i], at: new Date().toISOString() }))
        }
        await forget([item])
        sent++
      } catch (error) {
        if (isNetworkError(error)) {
          setStatus({ online: false })
          break
        }
        if (error instanceof HttpError && error.status === 409) break // the first try is still running on the server
        await replaceItem(item, { ...item, error: (error as Error).message })
        break
      }
    }
  } finally {
    setStatus({ syncing: false })
    if (sent) notifySynced()
  }
}

/**
 * Drops a queued write (after the server refused it). Later writes that change an entry it would have created go
 * with it, since there is nothing for them to change.
 */
export async function discard(seq: number) {
  await ready()
  const item = items.find((i) => i.seq === seq)
  if (!item) return
  const created = new Set(item.tempIds)
  const gone = items.filter((i) => i === item || (i.seq > seq && tempIdsIn(i.url).some((id) => created.has(id))))
  await forget(gone)
  notifySynced() // the pages show the server's data again
  void flush()
}

/** Tries a refused write again. */
export async function retry(seq: number) {
  await ready()
  const item = items.find((i) => i.seq === seq)
  if (!item) return
  const { error: _, ...again } = item
  await replaceItem(item, again)
  await flush()
}

/** Sends what is waiting now, when the connection comes back, when the app is opened again, and every 30 s. */
export function startSync() {
  void ready().then(flush)
  window.addEventListener('online', () => {
    setStatus({ online: true })
    void flush()
  })
  window.addEventListener('offline', () => setStatus({ online: false }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flush()
  })
  setInterval(() => {
    if (items.length && !getStatus().failed) void flush()
  }, 30_000)
}

/** For tests: an empty queue, nothing loaded; with keepSaved like a reload of the page (the saved queue stays). */
export async function resetQueue({ keepSaved = false } = {}) {
  await flushing
  items = []
  ids.clear()
  loading = undefined
  if (!keepSaved) await persist(() => Promise.all([idb.clear('queue'), idb.clear('ids')]))
  publish()
}
