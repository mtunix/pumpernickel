// A minimal CacheStorage (the Cache API) for tests: the service worker's (sw.test.ts) and the page's (offline/person-data.ts).
const origin = 'https://app.test'

/** A minimal CacheStorage: requests are matched by URL; `stores` shows what is in it. */
export function fakeCaches() {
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
    has: async (name: string) => stores.has(name),
    delete: async (name: string) => stores.delete(name),
    match: async (request: Request | string, options: { cacheName: string }) =>
      stores.has(options.cacheName) ? (await open(options.cacheName)).match(request) : undefined,
  }
}
