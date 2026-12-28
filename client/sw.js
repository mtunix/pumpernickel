// Service worker (plain JS, not bundled): the app works offline with the data last seen.
// sw-plugin.ts fills in the version and the file lists at build time and writes it to dist/sw.js.
// - The app shell (HTML, JS, CSS, fonts, icons, manifest) is cached on install, one cache per version.
//   Opening any page's address (client/app/router.ts) gets index.html from it.
// - The barcode reader's chunk and wasm (~1 MB) are cached the first time they are used and kept while still current.
// - GET /api/* goes to the network first; without one (or on a 429 of the rate limit), the last answer is served,
//   marked X-Served-From: cache. Each person's answers are kept apart, in the cache api-<user id>: the page says whose
//   data a request is for (X-Pumpernickel-Person, client/offline/http.ts; the server refuses it with 401 when someone
//   else is signed in on the device by now), so one person's saved answers are never another's. A request without it
//   (nobody signed in, signing in) goes to the network only. Signing out deletes the person's cache (person-data.ts).
//   Writes are never touched here: the page queues them (client/offline/queue.ts).
// - A new version waits until the page tells it to take over (a "Reload" button, or right away on the next launch).

const VERSION = '__VERSION__'
const PRECACHE = __PRECACHE__
const LAZY = __LAZY__
const BASE = __BASE__ // where the app is: '/', or a folder with a slash at both ends (Vite's base)

// In front of every cache's name: '' in a server's app; the app without one may share its address, and so the caches,
// with other sites, whose caches it never touches (docs/reference/standalone.md, "Names").
const OWN = __OWN_NAMES__

const SHELLS = `${OWN}shell-` // one per version
const SHELL = SHELLS + VERSION
const ASSETS = `${OWN}assets`
const personHeader = 'X-Pumpernickel-Person'
/** The cache of a person's API answers; none for a request without a person (or with an odd one). */
function apiCache(request) {
  const person = request.headers.get(personHeader)
  return person && /^[\w-]{1,64}$/.test(person) ? `${OWN}api-${person}` : undefined
}
const apiTimeout = 6000 // a bad connection falls back to the saved answer after this long
const apiEntries = 400 // at most this many saved API answers (oldest go first)

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith(SHELLS) && name !== SHELL) await caches.delete(name)
      const assets = await caches.open(ASSETS)
      for (const request of await assets.keys()) if (!LAZY.includes(new URL(request.url).pathname)) await assets.delete(request)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting()
  if (event.data === 'skipWaitingUnseen') event.waitUntil(skipWaitingUnseen(event.source))
})

/** Takes over, which loads every open page of the app anew, unless someone may be looking at another one than asking. (The browser lists the address's pages, other sites' too.) */
async function skipWaitingUnseen(asking) {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const inView = (page) => page.visibilityState === 'visible' && new URL(page.url).pathname.startsWith(BASE)
  if (!pages.some((page) => inView(page) && page.id !== asking?.id)) await self.skipWaiting()
}

/** API answers worth keeping for offline: not downloads, not searches (the page searches its saved foods), not signing in. */
function savable(url) {
  return (
    !url.pathname.startsWith('/api/export') &&
    !url.pathname.startsWith('/api/foods/') &&
    !url.searchParams.has('q') &&
    url.pathname !== '/api/health' &&
    url.pathname !== '/api/me' &&
    !url.pathname.startsWith('/api/auth/')
  )
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) {
    const cache = apiCache(request)
    if (cache && savable(url)) event.respondWith(networkFirst(request, cache))
    return
  }
  // The food packs of the app without a server (standalone/foods/): the products' are the site's to hand out.
  if (url.pathname.startsWith(`${BASE}foods/`) && !PRECACHE.includes(url.pathname)) return
  // Every page's address (/, /training, /more/profile, see app/router.ts) is the app: index.html, offline too.
  if (request.mode === 'navigate' && !PRECACHE.includes(url.pathname) && !LAZY.includes(url.pathname))
    event.respondWith(fromShell(`${BASE}index.html`, request))
  else if (PRECACHE.includes(url.pathname)) event.respondWith(fromShell(url.pathname, request))
  else if (LAZY.includes(url.pathname)) event.respondWith(cacheFirst(request))
})

async function fromShell(path, request) {
  return (await caches.match(path, { cacheName: SHELL })) ?? fetch(request)
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) await keep(cache, request, response)
  return response
}

/** Saves an answer; without room for it on the phone it isn't kept, and still goes to the page. */
async function keep(cache, request, response) {
  try {
    await cache.put(request, response.clone())
  } catch (error) {
    console.warn('service worker: could not save', request.url, error)
  }
}

/** The saved answer (in the person's cache), marked so the page can say it shows saved data. */
async function saved(request, cacheName) {
  const cached = await caches.match(request, { cacheName }) // (opening it would make an empty one)
  if (!cached) return undefined
  const headers = new Headers(cached.headers)
  headers.set('X-Served-From', 'cache')
  return new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers })
}

/** 502/503/504 from the proxy in front of the app (not JSON from the app): the server is down, e.g. restarting. */
const unreachable = (response) => [502, 503, 504].includes(response.status) && !response.headers.get('Content-Type')?.includes('application/json')

/** Also a 429 of the server's rate limit (server/platform/rate-limit.ts): like the server being down, the saved answer if any. */
const temporary = (response) => unreachable(response) || response.status === 429

/** How often each person's cache was made here: one that was there, or made meanwhile, and is gone was deleted. */
const made = new Map()

async function networkFirst(request, cacheName) {
  const before = caches.has(cacheName)
  const madeBefore = made.get(cacheName)
  const network = fetch(request).then(async (response) => {
    if (temporary(response)) return (await saved(request, cacheName)) ?? response
    // Signed out meanwhile: their cache was deleted, and stays so. (Not seen when none of their answers was kept yet:
    // signing out while a new person's very first ones are all still on their way.)
    const there = await caches.has(cacheName)
    const signedOut = !there && ((await before) || made.get(cacheName) !== madeBefore)
    if (response.ok && !signedOut) {
      const cache = await caches.open(cacheName)
      if (!there) made.set(cacheName, (made.get(cacheName) ?? 0) + 1)
      await keep(cache, request, response)
      const keys = await cache.keys()
      for (const old of keys.slice(0, Math.max(0, keys.length - apiEntries))) await cache.delete(old)
    }
    return response
  })
  network.catch(() => {}) // handled below; no "unhandled rejection" when the saved copy answered first
  // Slow network: answer from the saved copy after apiTimeout, if there is one (the network answer still updates it).
  const slow = new Promise((resolve) => setTimeout(resolve, apiTimeout)).then(() => saved(request, cacheName))
  try {
    const first = await Promise.race([network, slow])
    return first ?? (await network)
  } catch {
    return (await saved(request, cacheName)) ?? Response.error()
  }
}
