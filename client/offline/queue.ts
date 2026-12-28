// The offline write queue: the common changes (logging food, weigh-ins, sets, activities, …; which ones and what
// they show meanwhile is writes.ts) are kept on the phone when there is no connection and sent later, in order. Each
// carries an Idempotency-Key, so a resend after a lost answer is not stored twice (server/platform/idempotency.ts).
// Entries created offline get temporary (negative) ids; the server's answer maps them to the real ones, and later
// changes to them are sent with the real id.
// The queue is a person's (their database, idb.ts): it is sent as theirs (X-Pumpernickel-Person), so the server refuses
// it (401) rather than take it as someone else's; after a 401 it waits (paused) until that person signs in again.
import { activePerson } from '../common/person.ts'
import * as idb from './idb.ts'
import { HttpError, isNetworkError, json, keepsOrder, RateLimited, reachable, send } from './http.ts'
import { getT } from '../i18n/index.ts'
import { getStatus, notifySynced, setStatus } from './status.ts'
import { labelOf, type Method, type PendingWrite } from './writes.ts'

export type QueuedWrite = PendingWrite & {
  seq: number // order of sending, and its key in the database (newSeq)
  method: Method
  key: string // Idempotency-Key
  label: string // what it was, in the language when it was queued (the status bar makes it again: labelOf)
  createdAt: string
  tempIds: number[] // the temporary ids in optimistic, in the order the server's answer has the real ones
  error?: string // the server refused it; the queue waits until it is discarded or retried
}

let items: QueuedWrite[] = []
const ids = new Map<number, number>() // temporary → real
let loading: Promise<void> | undefined
let unread = false // the saved queue could not be read: tried again at the next use (ready)
let flushing: Promise<boolean> | undefined
let flushAgain = false // asked to send while sending: go round once more (the connection may be back)
let notBefore = 0 // the server's rate limit said "not now" (429): nothing is sent before this time
let laterTimer: ReturnType<typeof setTimeout> | undefined
let owner: string | null = null // whose queue it is (read when loaded): sent as theirs
let paused = false // a 401: nothing is sent until the person is signed in again (resumeSync)

/**
 * A 429 of the server's rate limit: the change stays queued, not refused, and the queue is sent again once the
 * limit allows (Retry-After, at most 5 minutes so an odd value can't hold the queue for long; at least 1 s).
 */
function sendLater(seconds: number) {
  const ms = Math.min(Math.max(seconds, 1), 300) * 1000
  notBefore = Date.now() + ms
  clearTimeout(laterTimer)
  laterTimer = setTimeout(() => {
    notBefore = 0 // a timer can fire a little before the clock says the time is up
    void flush()
  }, ms)
}

/** IndexedDB can be missing or refuse (private mode); the queue then lives only as long as the page. */
async function persist(work: () => Promise<unknown>) {
  try {
    await work()
  } catch (error) {
    console.warn('offline queue: could not save on the phone', error)
  }
}

async function load() {
  const loads = ++loaded
  owner = activePerson()?.id ?? null
  try {
    const read = await idb.getAll<QueuedWrite>('queue')
    const month = new Date(Date.now() - 30 * 86_400_000).toISOString()
    const known: [number, number][] = []
    for (const { temp, real, at } of await idb.getAll<{ temp: number; real: number; at: string }>('ids')) {
      if (at < month)
        await idb.remove('ids', temp) // nothing refers to them any more
      else known.push([temp, real])
    }
    if (loads !== loaded) return // forgotten meanwhile (another person's data is shown): theirs isn't this
    // Changes made while it could not be read are here already, and may not be saved. One the server took meanwhile has
    // overtaken the saved ones: an older one of the same thing goes over it now. Accepted: the urls don't tell whether
    // the newer one replaces it (an entry's change holds only what was changed, those of sets build on each other), and
    // holding everything back until the queue is read would send nothing where the storage never opens.
    const saved = new Set(read.map((item) => item.seq))
    const here = new Map(items.map((item) => [item.seq, item]))
    const unsaved = items.filter((item) => !saved.has(item.seq))
    items = [...read.map((item) => here.get(item.seq) ?? item), ...unsaved].sort((a, b) => a.seq - b.seq)
    for (const [temp, real] of known) ids.set(temp, real)
    for (const item of unsaved) await persist(() => idb.put('queue', item))
  } catch (error) {
    if (loads !== loaded) return
    unread = true
    if (!warned) console.warn('offline queue: could not read the saved changes', error)
    warned = true
  }
  publish()
}

let loaded = 0 // loads begun or forgotten: a load's reading counts only while it is the last of them

let warned = false // that it could not be read: said once, not at every use

/** The queue read (once, unless that failed); read anew when it is another person's than the active one (the account switcher). */
const ready = () => {
  if (loading && owner !== (activePerson()?.id ?? null)) forgetLoaded()
  if (unread) loading = undefined
  unread = false
  return (loading ??= load())
}

/** Resolves once the saved queue is read (after a reload the pages must wait for it to show the waiting changes). */
export const queueLoaded = ready

function publish() {
  const failed = items.find((item) => item.error)
  const label = failed && labelOf(failed.method, failed.url, failed.optimistic)
  setStatus({ pending: items.length, failed: failed ? { seq: failed.seq, label: label || failed.label, error: failed.error! } : null })
}

/** The writes not sent yet, oldest first (the pages show them on top of what the server has). */
export const pendingWrites = (): readonly QueuedWrite[] => items

/** The real id of an entry created offline once it is known, else the id itself. */
export const realId = (id: number) => ids.get(id) ?? id

const tempIdPattern = /\/(-\d+)(?=\/|$|\?)/g

/** The url with the temporary ids that are known by now replaced with the real ones. */
function resolveUrl(url: string) {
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

let lastSeq = 0
/**
 * A number for a new change: after all that wait here, and by the time after those another tab of the app has saved
 * since. Its last three digits are random: two tabs that count on from the same saved change would otherwise come to
 * the same number, and the later one overwrite the other's change in the database.
 */
function newSeq() {
  lastSeq = Math.max(lastSeq + 1, ...items.map((item) => item.seq + 1), Date.now() * 1000) + Math.floor(Math.random() * 1000)
  return lastSeq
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

/** What hears of a change the server has taken, sent at once or from the queue. */
type TakenListener = (change: PendingWrite) => void
const takenListeners = new Set<TakenListener>()

/** Hears of every change the server has taken (common/saved-copies.ts). */
export const onTaken = (listener: TakenListener) => void takenListeners.add(listener)

/** With the server's answer in place of an optimistic one with temporary ids: the entry as the pages read it now. */
function announce({ method, url, body, optimistic }: PendingWrite, answer: unknown) {
  const change = { method, url, body, optimistic: tempIdsOf(optimistic).length ? answer : optimistic }
  for (const listener of takenListeners) listener(change)
}

/**
 * Sends a write now when nothing is waiting and there is a connection; otherwise (or when it fails for lack of a
 * network, or the server's rate limit answers 429) queues it and answers `optimistic`. A refusal by the server is
 * thrown as an HttpError, as before.
 */
export async function write<T>(method: Method, url: string, body?: unknown, options: { optimistic?: T } = {}): Promise<T> {
  // One write at a time: one sent while an earlier one is still on its way could overtake it (and if the earlier one
  // then fails for lack of a network, it would be queued and sent after it), e.g. "day complete" on, off.
  // (A transport that keeps the order itself gets each at once: a page closed meanwhile has sent them all.)
  const earlier = keepsOrder() ? undefined : writing
  const person = activePerson()?.id ?? null // whose change it is: the person using the app when it was made
  let done = () => {}
  writing = new Promise<void>((resolve) => (done = resolve))
  try {
    await earlier
    return await writeNow(method, url, body, options, person)
  } finally {
    done()
  }
}

let writing: Promise<void> = Promise.resolve()

async function writeNow<T>(method: Method, url: string, body: unknown, options: { optimistic?: T }, person: string | null): Promise<T> {
  await ready()
  // Someone else uses the app by now (the account switcher): the change of the one before is neither sent as the new
  // person's nor kept in their queue.
  if (owner !== person || (activePerson()?.id ?? null) !== person) throw new Error(getT().offline.errors.otherPerson)
  url = resolveUrl(url)
  const key = newKey()
  if (!items.length && !tempIdsIn(url).length && reachable() && Date.now() >= notBefore && !paused) {
    try {
      const answer = await json<T>(await send(method, url, body, key, owner))
      setStatus({ online: true })
      announce({ method, url, body, optimistic: options.optimistic }, answer)
      return answer
    } catch (error) {
      if (error instanceof RateLimited) sendLater(error.retryAfter)
      else if (isUnauthorized(error))
        paused = true // kept for when they are signed in again
      else if (!isNetworkError(error)) throw error
      else setStatus({ online: false })
    }
  }
  const item: QueuedWrite = {
    seq: newSeq(),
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

/**
 * Sends the queued writes in order until one fails; a network failure or the rate limit (429) leaves it for the next
 * try, only a refusal by the server stops the queue. Answers whether any was sent (the pages hear it too, notifySynced).
 */
export function flush(): Promise<boolean> {
  if (flushing) {
    flushAgain = true
    return flushing
  }
  flushing = (async () => {
    let sent = 0
    do {
      flushAgain = false
      sent += await sendQueued()
    } while (flushAgain)
    return sent > 0
  })().finally(() => (flushing = undefined))
  return flushing
}

/** A 401: the person's session ended, or someone else is signed in on the device now. Not a refusal of the change. */
const isUnauthorized = (error: unknown) => error instanceof HttpError && error.status === 401

/** Answers how many it sent. */
async function sendQueued() {
  await ready()
  if (Date.now() < notBefore) return 0 // the rate limit's timer sends them (sendLater)
  let sent = 0
  try {
    // (paused meanwhile: a switch to another person waits for the change on its way only, unloadQueue)
    while (!paused && items.length && !items[0].error) {
      const item = items[0]
      setStatus({ syncing: true })
      const url = resolveUrl(item.url)
      if (tempIdsIn(url).length) {
        await replaceItem(item, { ...item, error: getT().offline.errors.neverSaved })
        break
      }
      try {
        const answer = await json(await send(item.method, url, item.body, item.key, owner))
        setStatus({ online: true })
        const real = realIdsOf(answer)
        for (const [i, temp] of item.tempIds.entries()) {
          if (real[i] === undefined) continue
          ids.set(temp, real[i])
          await persist(() => idb.put('ids', { temp, real: real[i], at: new Date().toISOString() }))
        }
        await forget([item])
        announce({ ...item, url }, answer)
        sent++
      } catch (error) {
        if (isNetworkError(error)) {
          setStatus({ online: false })
          break
        }
        if (error instanceof RateLimited) {
          sendLater(error.retryAfter)
          break
        }
        if (error instanceof HttpError && error.status === 409) break // the first try is still running on the server
        if (isUnauthorized(error)) {
          paused = true // stays queued for when they are signed in again (resumeSync)
          break
        }
        await replaceItem(item, { ...item, error: (error as Error).message })
        break
      }
    }
  } finally {
    setStatus({ syncing: false })
    if (sent) notifySynced()
  }
  return sent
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

/**
 * Catches up with the server when the connection comes back, when the app is opened again, and every 30 s: sends what
 * is waiting (the first time when a person's data is shown: offline/person-data.ts, resumeSync), and when nothing went
 * out has the pages read again what they show from the phone.
 */
export function startSync() {
  window.addEventListener('online', () => {
    setStatus({ online: true })
    void catchUp()
  })
  window.addEventListener('offline', () => setStatus({ online: reachable() }))
  setStatus({ online: reachable() })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void catchUp()
  })
  setInterval(() => {
    if (!getStatus().failed) void catchUp()
  }, 30_000)
}

async function catchUp() {
  const sent = await flush()
  if (!sent && getStatus().stale && reachable() && document.visibilityState !== 'hidden') notifySynced()
}

/** Sends again what is waiting (the person is signed in again, or another person's queue was loaded). */
export function resumeSync() {
  paused = false
  void flush()
}

function forgetLoaded() {
  loaded++
  items = []
  ids.clear()
  loading = undefined
  unread = false
  owner = null
  notBefore = 0
  clearTimeout(laterTimer)
}

/**
 * Before another person's data is shown (offline/person-data.ts): stops sending, waits for what is on its way, and
 * forgets the queue in memory (it stays saved in its person's database). The next use reads the then active person's;
 * resumeSync sends it.
 */
export async function unloadQueue() {
  paused = true
  await flushing
  await writing
  forgetLoaded()
  publish()
}

/** For tests: an empty queue, nothing loaded, sending; with keepSaved like a reload of the page (the saved queue stays). */
export async function resetQueue({ keepSaved = false } = {}) {
  await flushing
  forgetLoaded()
  paused = false
  if (!keepSaved) await persist(() => Promise.all([idb.clear('queue'), idb.clear('ids')]))
  publish()
}
