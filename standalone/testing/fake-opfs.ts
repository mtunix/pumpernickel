// The browser's own files (OPFS), in memory: as much of them as SQLite's "opfs-sahpool" uses, so that the tests run its
// real code in Node, with a browser that is closed, runs out of room or loses its power at any one write.
// SQLite's own build for Node has no such files, so loadBrowserSqlite loads the one for browsers.
import { readFileSync } from 'node:fs'
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'

/** What a file holds: as written, and as last flushed (what is left when the power goes). */
type Content = { now: Uint8Array; flushed: Uint8Array }
type Write = 'write' | 'truncate' | 'flush' | 'create'

class Handle {}

class FakeFile extends Handle {
  readonly kind = 'file'
  held = false
  readonly content: Content
  readonly #disk: FakeOpfs
  constructor(disk: FakeOpfs, content: Content = { now: new Uint8Array(), flushed: new Uint8Array() }) {
    super()
    this.#disk = disk
    this.content = content
  }

  async getFile() {
    return new Blob([this.content.now as Uint8Array<ArrayBuffer>])
  }

  async createSyncAccessHandle() {
    if (this.held) throw Object.assign(new Error('Access Handles cannot be created'), { name: 'NoModificationAllowedError' })
    this.held = true
    const { content } = this
    /** The content with size bytes: in the buffer it is in while there is room (most writes add a little at the end). */
    const resized = (size: number) => {
      const { now } = content
      if (now.byteOffset === 0 && size <= now.buffer.byteLength) return new Uint8Array(now.buffer, 0, size).fill(0, Math.min(size, now.length))
      const next = new Uint8Array(new ArrayBuffer(size * 2), 0, size)
      next.set(now)
      return next
    }
    return {
      getSize: () => content.now.length,
      close: () => void (this.held = false),
      read(into: Uint8Array, { at = 0 } = {}) {
        const found = content.now.subarray(at, at + into.byteLength)
        new Uint8Array(into.buffer, into.byteOffset, into.byteLength).set(found)
        return found.length
      },
      write: (from: Uint8Array, { at = 0 } = {}) => {
        this.#disk.happens('write')
        const bytes = new Uint8Array(from.buffer, from.byteOffset, from.byteLength)
        if (at + bytes.length > content.now.length) content.now = resized(at + bytes.length)
        content.now.set(bytes, at)
        return bytes.length
      },
      truncate: (size: number) => {
        this.#disk.happens('truncate')
        content.now = resized(size)
      },
      flush: () => {
        this.#disk.happens('flush')
        if (this.#disk.keepsFlushed) content.flushed = content.now.slice()
      },
    }
  }
}

class FakeFolder extends Handle {
  readonly kind = 'directory'
  readonly entries = new Map<string, FakeFile | FakeFolder>()
  readonly #disk: FakeOpfs
  constructor(disk: FakeOpfs) {
    super()
    this.#disk = disk
  }

  async #get<T>(name: string, create: boolean | undefined, make: () => T) {
    if (!this.entries.has(name)) {
      if (!create) throw Object.assign(new Error(`${name} is not there`), { name: 'NotFoundError' })
      this.#disk.happens('create')
      this.entries.set(name, make() as never)
    }
    return this.entries.get(name) as T
  }
  getDirectoryHandle = (name: string, { create }: { create?: boolean } = {}) => this.#get(name, create, () => new FakeFolder(this.#disk))
  getFileHandle = (name: string, { create }: { create?: boolean } = {}) => this.#get(name, create, () => new FakeFile(this.#disk))
  removeEntry = async (name: string) => void this.entries.delete(name)
  async *[Symbol.asyncIterator]() {
    yield* [...this.entries]
  }
  values = () => this.entries.values()
}

/** The files of one browser. */
export class FakeOpfs {
  root = new FakeFolder(this)
  /** Every change of a file from now on (its making too), counted; onChange hears the number before it happens, and may throw. */
  changes = 0
  /** Whether what was flushed is kept apart, for copy({ powerCut }). */
  keepsFlushed = false
  onChange: (count: number, what: Write) => void = () => {}

  happens(what: Write) {
    this.onChange(++this.changes, what)
  }

  /** What each file of SQLite's holds, its name in the pool first. */
  *files(folder = this.root): Generator<Content> {
    for (const entry of folder.entries.values()) {
      if (entry instanceof FakeFile) yield entry.content
      else yield* this.files(entry)
    }
  }

  /** The files as they are at this moment, for another start: as written, or (powerCut) only what was flushed. */
  copy({ powerCut = false } = {}): FakeOpfs {
    const copy = new FakeOpfs()
    const fill = (from: FakeFolder, to: FakeFolder) => {
      for (const [name, entry] of from.entries) {
        if (entry instanceof FakeFile) {
          const content = entry.content[powerCut ? 'flushed' : 'now']
          to.entries.set(name, new FakeFile(copy, { now: content.slice(), flushed: content.slice() }))
        } else {
          const folder = new FakeFolder(copy)
          to.entries.set(name, folder)
          fill(entry, folder)
        }
      }
    }
    fill(this.root, copy.root)
    copy.keepsFlushed = this.keepsFlushed
    return copy
  }

  /** Makes this browser's files the ones navigator.storage gives. */
  use() {
    Object.assign(globalThis, { FileSystemHandle: Handle, FileSystemDirectoryHandle: FakeFolder, FileSystemFileHandle: FakeFile })
    Object.defineProperty(navigator, 'storage', { value: { getDirectory: async () => this.root }, configurable: true })
    return this
  }
}

/** SQLite as the browser loads it, a new one each time (it keeps the files it opened, so each start needs its own). */
export async function loadBrowserSqlite(): Promise<Sqlite3Static> {
  const dist = new URL('../../node_modules/@sqlite.org/sqlite-wasm/dist/', import.meta.url)
  const { default: start } = await import(new URL('index.mjs', dist).href)
  const { fetch } = globalThis
  const { warn, error } = console
  console.warn = console.error = () => {} // (it keeps both: the tests make every write fail, and it would print each)
  // (Node's fetch reads no files.)
  globalThis.fetch = async () => new Response(readFileSync(new URL('sqlite3.wasm', dist)), { headers: { 'Content-Type': 'application/wasm' } })
  try {
    return await start()
  } finally {
    globalThis.fetch = fetch
    Object.assign(console, { warn, error })
  }
}
