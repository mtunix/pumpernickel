// The service worker (client/sw.js, filled in by sw-plugin.ts) run against an in-memory Cache API and a fake network.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { serviceWorkerSource } from '../sw-plugin.ts'
import { fakeCaches } from './testing/test-caches.ts'

const origin = 'https://app.test' // (the fake caches' too)
const source = readFileSync(path.resolve(import.meta.dirname, 'sw.js'), 'utf8')

function build(files: Record<string, string>, options?: Parameters<typeof serviceWorkerSource>[2]) {
  return serviceWorkerSource(source, new Map(Object.entries(files)), options)
}

const files = {
  'index.html': '<html>v1</html>',
  'assets/index-abc.js': 'app()',
  'assets/zxing-detector-def.js': 'zxing()',
  'assets/zxing_reader-123.wasm': 'wasm',
  'icons/icon.svg': '<svg/>',
  'third-party-licenses.txt': 'licences',
}

type Listener = (event: Record<string, unknown>) => void

/** Runs the worker's code with fake globals; answers its event handlers and what it did. */
function runWorker(code: string, caches: ReturnType<typeof fakeCaches>, network: (request: Request) => Promise<Response>) {
  const listeners = new Map<string, Listener>()
  const self = {
    location: { origin },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    clients: { claim: vi.fn(async () => {}) },
    skipWaiting: vi.fn(),
  }
  // Relative URLs resolve against the worker's origin, as in a browser.
  class WorkerRequest extends Request {
    constructor(input: string | Request, init: RequestInit = {}) {
      const { cache: _, ...rest } = init
      super(typeof input === 'string' ? new URL(input, origin) : input, rest)
    }
  }
  new Function('self', 'caches', 'fetch', 'Request', code)(self, caches, network, WorkerRequest)

  async function waitUntil(type: string, extra: Record<string, unknown> = {}) {
    let work: Promise<unknown> = Promise.resolve()
    listeners.get(type)!({ ...extra, waitUntil: (promise: Promise<unknown>) => (work = promise) })
    await work
  }
  /** What the worker answers for a request; undefined when it lets the browser handle it. */
  async function request(url: string, { mode, ...init }: Omit<RequestInit, 'mode'> & { mode?: string } = {}) {
    const request = new Request(new URL(url, origin), init)
    if (mode) Object.defineProperty(request, 'mode', { value: mode }) // "navigate" can't be set in the constructor
    let answer: Promise<Response> | undefined
    listeners.get('fetch')!({ request, respondWith: (response: Promise<Response>) => (answer = response) })
    return answer && (await answer)
  }
  return { self, listeners, waitUntil, request }
}

/** A request of Ann's page (offline/http.ts says whose data it is for). */
const ann = { headers: { 'X-Pumpernickel-Person': 'ann-id' } }

const online = async (request: Request) => new Response(`network ${new URL(request.url).pathname}${new URL(request.url).search}`)
const offline = async () => {
  throw new TypeError('Failed to fetch')
}

test('the build fills in a version that changes with any file, and splits the lazy files off', () => {
  const code = build(files)
  expect(code).toContain('const PRECACHE = ["/assets/index-abc.js","/icons/icon.svg","/index.html","/third-party-licenses.txt"]')
  expect(code).toContain('const LAZY = ["/assets/zxing-detector-def.js","/assets/zxing_reader-123.wasm"]')
  const version = code.match(/const VERSION = "(\w+)"/)![1]
  expect(build({ ...files, 'index.html': '<html>v2</html>' })).not.toContain(version)
  expect(build(files)).toContain(version)
})

test('install caches the app shell; the page is served from it, offline too', async () => {
  const caches = fakeCaches()
  const worker = runWorker(build(files), caches, offline)
  await worker.waitUntil('install')
  const shell = [...caches.stores.keys()].find((name) => name.startsWith('shell-'))!
  expect([...caches.stores.get(shell)!.keys()]).toEqual([
    `${origin}/assets/index-abc.js`,
    `${origin}/icons/icon.svg`,
    `${origin}/index.html`,
    `${origin}/third-party-licenses.txt`,
  ])
  expect(await (await worker.request('/', { mode: 'navigate' }))!.text()).toBe('cached /index.html')
  for (const page of ['/training?date=2026-12-14', '/more/profile', '/more/foods/recipes'])
    expect(await (await worker.request(page, { mode: 'navigate' }))!.text(), page).toBe('cached /index.html')
  expect(await (await worker.request('/assets/index-abc.js'))!.text()).toBe('cached /assets/index-abc.js')
})

test("in a folder (Vite's base) every file is cached there, and its pages are served from it", async () => {
  const code = build(files, { base: '/pumpernickel/', isLazy: (file) => file.includes('detector') })
  expect(code).toContain('const LAZY = ["/pumpernickel/assets/zxing-detector-def.js"]')
  const caches = fakeCaches()
  const worker = runWorker(code, caches, offline)
  await worker.waitUntil('install')
  const shell = [...caches.stores.values()][0]
  expect([...shell.keys()]).toContain(`${origin}/pumpernickel/assets/zxing_reader-123.wasm`)
  for (const page of ['/pumpernickel/', '/pumpernickel/more/foods'])
    expect(await (await worker.request(page, { mode: 'navigate' }))!.text(), page).toBe('cached /pumpernickel/index.html')
})

test('the food packs beside the app are left to the web server, but those saved with it', async () => {
  const code = build({ ...files, 'foods/bls-1.jsonl.gz': 'generic foods' }, { base: '/pumpernickel/' })
  const worker = runWorker(code, fakeCaches(), online)
  await worker.waitUntil('install')
  expect(await (await worker.request('/pumpernickel/foods/bls-1.jsonl.gz'))!.text()).toBe('cached /pumpernickel/foods/bls-1.jsonl.gz')
  expect(await worker.request('/pumpernickel/foods/off-de-1.jsonl.gz', { mode: 'navigate' })).toBeUndefined()
  expect(await worker.request('/pumpernickel/foods/foods.json')).toBeUndefined()
})

test('API reads: network first and saved; offline the saved answer, marked; writes and searches are left alone', async () => {
  const caches = fakeCaches()
  let network = online
  const worker = runWorker(build(files), caches, (request) => network(request))
  const first = await worker.request('/api/energy/2026-11-10', ann)
  expect(await first!.text()).toBe('network /api/energy/2026-11-10')
  expect(first!.headers.get('X-Served-From')).toBeNull()

  network = offline
  const saved = await worker.request('/api/energy/2026-11-10', ann)
  expect(await saved!.text()).toBe('network /api/energy/2026-11-10')
  expect(saved!.headers.get('X-Served-From')).toBe('cache')
  expect((await worker.request('/api/energy/2026-11-11', ann))!.type).toBe('error') // never loaded: a network error for the page
  expect([...caches.stores.keys()]).toEqual(['api-ann-id']) // Ann's own cache

  expect(await worker.request('/api/diary/1', { method: 'DELETE', ...ann })).toBeUndefined()
  expect(await worker.request('/api/foods/search?q=apfel', ann)).toBeUndefined()
  expect(await worker.request('/api/export.json', ann)).toBeUndefined()
})

test('the barcode reader is cached on first use; a new version drops old shells and lazy files no longer in use', async () => {
  const caches = fakeCaches()
  const v1 = runWorker(build(files), caches, online)
  await v1.waitUntil('install')
  await v1.waitUntil('activate')
  expect(await (await v1.request('/assets/zxing_reader-123.wasm'))!.text()).toBe('network /assets/zxing_reader-123.wasm')
  const offlineV1 = runWorker(build(files), caches, offline)
  expect(await (await offlineV1.request('/assets/zxing_reader-123.wasm'))!.text()).toBe('network /assets/zxing_reader-123.wasm')

  const { 'assets/zxing_reader-123.wasm': _, ...rest } = files
  const v2 = runWorker(build({ ...rest, 'assets/zxing_reader-456.wasm': 'wasm 2', 'index.html': '<html>v2</html>' }), caches, online)
  await v2.waitUntil('install')
  expect([...caches.stores.keys()].filter((name) => name.startsWith('shell-'))).toHaveLength(2) // the old one still serves until v2 takes over
  await v2.waitUntil('activate')
  expect([...caches.stores.keys()].filter((name) => name.startsWith('shell-'))).toHaveLength(1)
  expect([...caches.stores.get('assets')!.keys()]).toEqual([])
  expect(v2.self.clients.claim).toHaveBeenCalled()
})

test("with names of its own (an address shared with other sites) it keeps to them, and leaves another site's caches", async () => {
  const caches = fakeCaches()
  const theirs = ['shell-theirs', 'assets', 'api-ann-id', 'workbox-precache']
  for (const name of theirs) await (await caches.open(name)).put(new Request(`${origin}/theirs.js`), new Response('theirs'))
  const start = async (page: string) => {
    const worker = runWorker(build({ ...files, 'index.html': page }, { names: 'pumpernickel-' }), caches, online)
    await worker.waitUntil('install')
    await worker.waitUntil('activate')
    return worker
  }
  await start('<html>v1</html>')
  const worker = await start('<html>v2</html>')
  await worker.request('/assets/zxing_reader-123.wasm')
  await worker.request('/api/energy/2026-11-19', ann)

  const ours = [...caches.stores.keys()].filter((name) => !theirs.includes(name))
  expect(ours.sort()).toEqual(['pumpernickel-api-ann-id', 'pumpernickel-assets', expect.stringMatching(/^pumpernickel-shell-\w+$/)])
  for (const name of theirs) expect([...caches.stores.get(name)!.keys()]).toEqual([`${origin}/theirs.js`])
})

test('a new version takes over only when the page says so', () => {
  const worker = runWorker(build(files), fakeCaches(), online)
  worker.listeners.get('message')!({ data: 'hello' })
  expect(worker.self.skipWaiting).not.toHaveBeenCalled()
  worker.listeners.get('message')!({ data: 'skipWaiting' })
  expect(worker.self.skipWaiting).toHaveBeenCalled()
})

test('a new version found by a page nobody sees waits while another page of the app is in view', async () => {
  const worker = runWorker(build(files), fakeCaches(), online)
  const asking = { id: 'a', visibilityState: 'visible', url: `${origin}/` }
  const another = { id: 'b', url: `${origin}/training` }
  let pages = [asking, { ...another, visibilityState: 'visible' }]
  Object.assign(worker.self.clients, { matchAll: async () => pages })
  await worker.waitUntil('message', { data: 'skipWaitingUnseen', source: asking })
  expect(worker.self.skipWaiting).not.toHaveBeenCalled()
  pages = [asking, { ...another, visibilityState: 'hidden' }]
  await worker.waitUntil('message', { data: 'skipWaitingUnseen', source: asking })
  expect(worker.self.skipWaiting).toHaveBeenCalled()
})

test('a page of another site on the address holds no new version up', async () => {
  const worker = runWorker(build(files, { base: '/pumpernickel/' }), fakeCaches(), online)
  const asking = { id: 'a', visibilityState: 'visible', url: `${origin}/pumpernickel/` }
  Object.assign(worker.self.clients, { matchAll: async () => [asking, { id: 'b', visibilityState: 'visible', url: `${origin}/other/` }] })
  await worker.waitUntil('message', { data: 'skipWaitingUnseen', source: asking })
  expect(worker.self.skipWaiting).toHaveBeenCalled()
})

test('a 502 of the proxy (the server restarting) answers the saved copy; a JSON error of the app is passed on', async () => {
  const caches = fakeCaches()
  let network = online
  const worker = runWorker(build(files), caches, (request) => network(request))
  await worker.request('/api/energy/2026-11-10', ann)
  network = async () => new Response('Bad Gateway', { status: 502, headers: { 'Content-Type': 'text/plain' } })
  const saved = await worker.request('/api/energy/2026-11-10', ann)
  expect(saved!.headers.get('X-Served-From')).toBe('cache')
  expect(await saved!.text()).toBe('network /api/energy/2026-11-10')
  network = async () => Response.json({ error: 'ntfy down' }, { status: 502 })
  expect((await worker.request('/api/energy/2026-11-10', ann))!.status).toBe(502)
})

test('no room left on the phone to keep an answer: the page still gets it', async () => {
  const caches = fakeCaches()
  const open = caches.open
  caches.open = async (name) => ({
    ...(await open(name)),
    put: async () => {
      throw new DOMException('Quota exceeded.', 'QuotaExceededError')
    },
  })
  const worker = runWorker(build(files), caches, online)
  expect(await (await worker.request('/api/energy/2026-11-10', ann))!.text()).toBe('network /api/energy/2026-11-10')
  expect(await (await worker.request('/assets/zxing_reader-123.wasm'))!.text()).toBe('network /assets/zxing_reader-123.wasm')
})

test('an answer that arrives once the person has signed out (their cache is gone) is not kept', async () => {
  const caches = fakeCaches()
  let network = online
  const worker = runWorker(build(files), caches, (request) => network(request))
  await worker.request('/api/energy/2026-11-10', ann)
  let arrive: (() => void) | undefined
  network = async (request) => {
    await new Promise<void>((resolve) => (arrive = resolve))
    return online(request)
  }
  const answer = worker.request('/api/energy/2026-11-11', ann)
  await vi.waitFor(() => expect(arrive).toBeDefined())
  await caches.delete('api-ann-id') // offline/person-data.ts, deleteDataOf
  arrive!()
  expect(await (await answer)!.text()).toBe('network /api/energy/2026-11-11')
  expect([...caches.stores.keys()]).toEqual([])
})

test('signed out while the first answers of a new person arrive: the late one is not kept; signed in again, it is', async () => {
  const caches = fakeCaches()
  const arrive: (() => void)[] = []
  const worker = runWorker(build(files), caches, async (request) => {
    await new Promise<void>((resolve) => arrive.push(resolve))
    return online(request)
  })
  const [first, second, late] = ['/api/a', '/api/b', '/api/c'].map((url) => worker.request(url, ann))
  await vi.waitFor(() => expect(arrive).toHaveLength(3))
  arrive[0]() // two at once: both are kept
  arrive[1]()
  await Promise.all([first, second])
  expect(caches.stores.get('api-ann-id')!.size).toBe(2)
  await caches.delete('api-ann-id')
  arrive[2]()
  await late
  expect([...caches.stores.keys()]).toEqual([])

  const again = worker.request('/api/a', ann)
  await vi.waitFor(() => expect(arrive).toHaveLength(4))
  arrive[3]()
  await again
  expect([...caches.stores.keys()]).toEqual(['api-ann-id'])
})

test("a 429 of the server's rate limit answers the saved copy; without one the 429 is passed on", async () => {
  const caches = fakeCaches()
  let network = online
  const worker = runWorker(build(files), caches, (request) => network(request))
  await worker.request('/api/energy/2026-11-10', ann)
  network = async () => Response.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429, headers: { 'Retry-After': '42' } })
  const saved = await worker.request('/api/energy/2026-11-10', ann)
  expect(saved!.headers.get('X-Served-From')).toBe('cache')
  expect(await saved!.text()).toBe('network /api/energy/2026-11-10')
  const limited = await worker.request('/api/energy/2026-11-11', ann) // never loaded
  expect(limited!.status).toBe(429)
  expect(limited!.headers.get('Retry-After')).toBe('42')
})

test("each person's answers in a cache of their own: never another's, none without a person; signing in isn't kept", async () => {
  const caches = fakeCaches()
  let network = online
  const worker = runWorker(build(files), caches, (request) => network(request))
  const bea = { headers: { 'X-Pumpernickel-Person': 'bea-id' } }
  await worker.request('/api/energy/2026-11-10', ann)
  expect([...caches.stores.get('api-ann-id')!.keys()]).toEqual([`${origin}/api/energy/2026-11-10`])

  network = offline
  expect((await worker.request('/api/energy/2026-11-10', bea))!.type).toBe('error') // Ann's saved answer is not Bea's
  expect(await worker.request('/api/energy/2026-11-10')).toBeUndefined() // nobody's: the network's, the browser's to answer
  expect(await worker.request('/api/energy/2026-11-10', { headers: { 'X-Pumpernickel-Person': '../api' } })).toBeUndefined()
  expect((await worker.request('/api/energy/2026-11-10', ann))!.headers.get('X-Served-From')).toBe('cache')

  network = online
  // (Nor who is signed in on the device, for the account switcher: asked as nobody, but not kept even with a person.)
  for (const url of ['/api/me', '/api/auth/config', '/api/auth/sessions', '/api/auth/device', '/api/auth/device?x=1'])
    expect(await worker.request(url, ann), url).toBeUndefined()
  // A 401 (Ann's session ended, or Bea signed in on the device meanwhile) is passed on and not kept.
  network = async () => Response.json({ error: 'Please sign in.' }, { status: 401 })
  expect((await worker.request('/api/energy/2026-11-12', ann))!.status).toBe(401)
  expect([...caches.stores.keys()]).toEqual(['api-ann-id'])
  expect([...caches.stores.get('api-ann-id')!.keys()]).toEqual([`${origin}/api/energy/2026-11-10`])
})
