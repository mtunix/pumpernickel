// What the food packs leave on the device besides the filled databases (sqlite.ts): the packs downloaded and not
// filled in yet, and one record of how things stand. Both are in the browser's Cache Storage: it replaces an entry
// whole or not at all, and has room for files as they come.
import { names } from '../names.ts'

export type PackStore = {
  /** The record, as written last; undefined: never. */
  read(): Promise<unknown>
  write(record: unknown): Promise<void>
  /** A downloaded pack's bytes, or undefined. */
  open(file: string): Promise<ReadableStream<Uint8Array<ArrayBuffer>> | undefined>
  keep(file: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>
  /** The packs there are. */
  files(): Promise<string[]>
  drop(file: string): Promise<void>
}

const record = 'state'

/** The store in a cache of the browser's. */
export function storeIn(cache: Pick<Cache, 'match' | 'put' | 'delete' | 'keys'>): PackStore {
  // (Never asked of the network: an address in the cache alone.)
  const address = (name: string) => `https://food-packs.invalid/${name}`
  return {
    read: async () => (await cache.match(address(record)))?.json(),
    write: (state) => cache.put(address(record), Response.json(state)),
    open: async (file) => (await cache.match(address(file)))?.body ?? undefined,
    keep: (file, bytes) => cache.put(address(file), new Response(bytes)),
    files: async () => (await cache.keys()).map(({ url }) => url.slice(address('').length)).filter((name) => name !== record),
    drop: async (file) => void (await cache.delete(address(file))),
  }
}

export const openStore = async () => storeIn(await caches.open(`${names}food-packs`))
