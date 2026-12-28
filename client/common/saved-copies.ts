// The phone's saved copies of the API's answers (the service worker's cache, sw.js; without one, what this session
// read), kept up with the changes the server has taken. One left behind would show the day without them when the app is
// next without a connection: food would be logged a second time, a tap on a set would send the older count.
//
// One rule, whatever sent the change (a page, the queue once the connection is back or the app starts, any tab): when
// no other change has followed for a moment, or the app goes to the background, the copies that lack what was taken are
// read again, once each. writes.ts knows which: those that change when it lays the changes over them, and those where
// only the server can work out what a change does. Mostly the page has read its own again by then, and there is none.
// A change writes.ts doesn't know (a plan entry) names its url (copyBehind).
//
// And a url whose read fell back to its copy is behind, whoever asked for it: nobody can say what that copy lacks.
import { lacks, mayShowIn, onlyServerKnows, showsChanges, type OverlayContext, type PendingWrite } from '../offline/writes.ts'
import { reachable } from '../offline/http.ts'
import { onTaken, realId } from '../offline/queue.ts'
import { onSavedCopy, readForCopy, seenAnswers, settled } from './api.ts'
import { activePerson, apiCacheName, keptOfPerson, sameActivePerson } from './person.ts'

/** How long after the last change the copies are looked at; and tried again when one couldn't be read. */
const settledMs = 2000
const againMs = 30_000

let taken: PendingWrite[] = [] // by the server, since the copies were last looked at
const behind = new Set<string>() // the urls to read again
let timer: ReturnType<typeof setTimeout> | undefined // until the copies are looked at

keptOfPerson(() => {
  taken = []
  behind.clear()
  stopTimer()
})

onTaken((change) => {
  taken.push(change)
  for (const url of seenAnswers().keys()) if (onlyServerKnows(change, url)) behind.add(url)
  catchUpIn(settledMs)
})

onSavedCopy((url) => {
  behind.add(url)
  if (!timer) catchUpIn(againMs) // (the server couldn't be reached just now)
})

/** A change the server took shows in the answer of url, which the page doesn't read again itself. */
export function copyBehind(url: string) {
  behind.add(url)
  catchUpIn(settledMs)
}

/** The url was read, by a request sent after every change to it: its copy is as the server has it. */
export const copyCurrent = (url: string) => void behind.delete(url)

function stopTimer() {
  clearTimeout(timer)
  timer = undefined
}

function catchUpIn(ms: number) {
  stopTimer()
  timer = setTimeout(() => void catchUp(), ms)
}

async function catchUp() {
  stopTimer()
  if (!taken.length && !behind.size) return
  if (!reachable()) return // (the online event comes)
  const stillTheirs = sameActivePerson()
  await settled() // a page's read may bring the change; a change on its way would need another read
  if (!stillTheirs()) return // (taken is the next person's by now)
  const changes = taken
  taken = []
  const lacking = changes.length ? await copiesWithout(changes) : []
  if (!stillTheirs()) return
  const urls = new Set([...behind, ...lacking])
  behind.clear()
  const failed = await Promise.all([...urls].map(async (url) => ((await readForCopy(url)) ? [] : [url])))
  if (!stillTheirs()) return
  for (const url of failed.flat()) behind.add(url)
  if (behind.size && !taken.length) catchUpIn(againMs)
}

/** The urls whose copy lacks one of the changes. */
async function copiesWithout(changes: PendingWrite[]) {
  const copies = await copiesOf(changes)
  const context: OverlayContext = { realId, seen: (url) => copies.get(url) }
  const seen = seenAnswers() // (one read this session that only the server knows is behind already, or was read since)
  const isBehind = (url: string) => !seen.has(url) && changes.some((change) => onlyServerKnows(change, url))
  return [...copies].filter(([url, data]) => lacks(url, data, changes, context) || isBehind(url)).map(([url]) => url)
}

/**
 * The copies the changes may show in: every answer this session read, and from the sessions before those of the
 * changes' own days (a list over a time, asked for by today's date, is not asked for again).
 */
async function copiesOf(changes: PendingWrite[]) {
  const copies = new Map([...seenAnswers()].filter(([url]) => showsChanges(url)))
  const person = activePerson()
  try {
    const name = person && apiCacheName(person.id)
    if (!name || typeof caches === 'undefined' || !(await caches.has(name))) return copies
    const cache = await caches.open(name)
    for (const request of await cache.keys()) {
      const { pathname, search } = new URL(request.url)
      const url = pathname + search
      if (!copies.has(url) && !mayShowIn(url, changes)) continue
      const copy = await cache.match(request)
      if (copy) copies.set(url, await copy.json())
    }
  } catch (error) {
    console.warn('saved copies: could not look at them', error)
  }
  return copies
}

document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void catchUp())
window.addEventListener('online', () => catchUpIn(settledMs)) // (after the queue and the pages' reads)
