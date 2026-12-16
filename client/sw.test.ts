// The service worker (client/sw.js, filled in by sw-plugin.ts) run against an in-memory Cache API and a fake network.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { serviceWorkerSource } from '../sw-plugin.ts'

const origin = 'https://app.test'
const source = readFileSync(path.resolve(import.meta.dirname, 'sw.js'), 'utf8')

function build(files: Record<string, string>) {
  return serviceWorkerSource(source, new Map(Object.entries(files)))
}

const files = {
  'index.html': '<html>v1</html>',
  'assets/index-abc.js': 'app()',
  'assets/zxing-detector-def.js': 'zxing()',
  'assets/zxing_reader-123.wasm': 'wasm',
  'icons/icon.svg': '<svg/>',
}

/** A minimal CacheStorage: requests are matched by URL. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>()
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    const key = (request: Request | string) => new URL(typeof request === 'string' ? request : request.url, origin).href
    return {
      put: async (request: Request, response: Response) => void store.set(key(request), response),
      match: async (request: Request | string) => store.get(key(request))?.clone(),
      keys: async () => [...store.keys()].map((url) => new Request(url)),
      delete: async (request: Request) => store.delete(key(request)),
      addAll: async (requests: Request[]) => {
        for (const request of requests) store.set(key(request), new Response(`cached ${new URL(request.url).pathname}`))
      },
    }
  }
  return {
    stores,
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (request: string, options: { cacheName: string }) => (stores.has(options.cacheName) ? (await open(options.cacheName)).match(request) : undefined),
  }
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

const online = async (request: Request) => new Response(`network ${new URL(request.url).pathname}${new URL(request.url).search}`)
const offline = async () => {
  throw new TypeError('Failed to fetch')
}

test('the build fills in a version that changes with any file, and splits the lazy files off', () => {
  const code = build(files)
  expect(code).toContain('const PRECACHE = ["/assets/index-abc.js","/icons/icon.svg","/index.html"]')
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
  expect([...caches.stores.get(shell)!.keys()]).toEqual([`${origin}/assets/index-abc.js`, `${origin}/icons/icon.svg`, `${origin}/index.html`])
  expect(await (await worker.request('/', { mode: 'navigate' }))!.text()).toBe('cached /index.html')
  for (const page of ['/training?date=2026-12-14', '/more/profile', '/more/foods/recipes'])
    expect(await (await worker.request(page, { mode: 'navigate' }))!.text(), page).toBe('cached /index.html')
  expect(await (await worker.request('/assets/index-abc.js'))!.text()).toBe('cached /assets/index-abc.js')
})

test('API reads: network first and saved; offline the saved answer, marked; writes and searches are left alone', async () => {
  const caches = fakeCaches()
  let network = online
  const worker = runWorker(build(files), caches, (request) => network(request))
  const first = await worker.request('/api/energy/2026-11-10')
  expect(await first!.text()).toBe('network /api/energy/2026-11-10')
  expect(first!.headers.get('X-Served-From')).toBeNull()

  network = offline
  const saved = await worker.request('/api/energy/2026-11-10')
  expect(await saved!.text()).toBe('network /api/energy/2026-11-10')
  expect(saved!.headers.get('X-Served-From')).toBe('cache')
  expect((await worker.request('/api/energy/2026-11-11'))!.type).toBe('error') // never loaded: a network error for the page

  expect(await worker.request('/api/diary/1', { method: 'DELETE' })).toBeUndefined()
  expect(await worker.request('/api/foods/search?q=apfel')).toBeUndefined()
  expect(await worker.request('/api/export.json')).toBeUndefined()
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

test('a new version takes over only when the page says so', () => {
  const worker = runWorker(build(files), fakeCaches(), online)
  worker.listeners.get('message')!({ data: 'hello' })
  expect(worker.self.skipWaiting).not.toHaveBeenCalled()
  worker.listeners.get('message')!({ data: 'skipWaiting' })
  expect(worker.self.skipWaiting).toHaveBeenCalled()
})

test('a 502 of the proxy (the server restarting) answers the saved copy; a JSON error of the app is passed on', async () => {
  const caches = fakeCaches()
  let network = online
  const worker = runWorker(build(files), caches, (request) => network(request))
  await worker.request('/api/energy/2026-11-10')
  network = async () => new Response('Bad Gateway', { status: 502, headers: { 'Content-Type': 'text/plain' } })
  const saved = await worker.request('/api/energy/2026-11-10')
  expect(saved!.headers.get('X-Served-From')).toBe('cache')
  expect(await saved!.text()).toBe('network /api/energy/2026-11-10')
  network = async () => Response.json({ error: 'ntfy down' }, { status: 502 })
  expect((await worker.request('/api/energy/2026-11-10'))!.status).toBe(502)
})

test("a 429 of the server's rate limit answers the saved copy; without one the 429 is passed on", async () => {
  const caches = fakeCaches()
  let network = online
  const worker = runWorker(build(files), caches, (request) => network(request))
  await worker.request('/api/energy/2026-11-10')
  network = async () => Response.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429, headers: { 'Retry-After': '42' } })
  const saved = await worker.request('/api/energy/2026-11-10')
  expect(saved!.headers.get('X-Served-From')).toBe('cache')
  expect(await saved!.text()).toBe('network /api/energy/2026-11-10')
  const limited = await worker.request('/api/energy/2026-11-11') // never loaded
  expect(limited!.status).toBe(429)
  expect(limited!.headers.get('Retry-After')).toBe('42')
})
