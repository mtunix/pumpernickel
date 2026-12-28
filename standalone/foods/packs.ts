// The reference foods of the app without a server: which are here, which the site offers, and the work of getting them
// from one to the other. What the food import is to a server (server/food-data/import-runner.ts), in the worker that
// answers requests; the work itself is another worker's (fill.ts), so nobody waits for it.
//
// The generic foods of the food country (BLS, USDA) are fetched without asking. Its products are fetched when the
// person says so, and a newer pack only when they say so again. Each fill makes a new database beside the one in use,
// which is used until the new one is whole: whatever goes wrong meanwhile, the foods from before are there.
import type { FoodCountry } from '../../server/food-data/countries.ts'
import type { FoodsDatabase } from '../../server/food-data/database.ts'
import { packFormat, type FoodPack, type FoodPacks as Manifest } from '../../server/food-data/pack.ts'
import type { FoodPacksStatus, PackProblem, PackShown, PackWork } from '../../shared/food-data/packs.ts'
import type { RefSource } from '../../shared/food-data/item.ts'
import { FillError, problemOf, type FillJob, type FillStep } from './fill.ts'
import type { PackStore } from './store.ts'

/** What the work is done with: the browser's (browser.ts), or a test's. */
export type PackTools = {
  store: PackStore
  /** Reads the site's manifest; fails with a FillError. */
  manifest: () => Promise<Manifest>
  /** Starts a fill, away from here; done is fulfilled when the database is whole and let go of. */
  fill: (job: FillJob, progress: (step: FillStep) => void) => { done: Promise<void>; stop: () => void }
  databases: {
    open: (id: string) => Promise<{ db: FoodsDatabase; close: () => void }>
    ids: () => Promise<string[]>
    remove: (id: string) => Promise<void>
  }
  /** Runs work between two requests. */
  between: <T>(work: () => Promise<T>) => Promise<T>
  /** The bytes the browser still lets the app write, if it says. */
  room?: () => Promise<number | undefined>
  now?: () => number
}

/** Work as it is noted before it starts, so that the next start knows of one that was cut off. No packs: no foods. */
type Noted = { what: PackWork['what']; country: string; packs: FoodPack[]; tries: number }
type State = {
  /** The database in use. */
  used: { id: string; country: string; packs: FoodPack[] } | null
  job: Noted | null
  /** The last work, when it failed. Its packs are kept: trying again needs no second download. */
  failed: (Omit<Noted, 'tries'> & { problem: PackProblem }) | null
  /** The site's list as read last, for when it can't be. */
  manifest: Manifest | null
}
type Work = { id: string; note: Noted; at: PackWork; stopped: boolean; stop: () => void }

/** What a food takes in the database, its place in the indexes included (Germany's 252,000 products: 128 MB). */
const bytesPerFood = 520
const hour = 60 * 60_000
/** A fill that was cut off goes on by itself at the next start, but not for ever: it may be what ends the app. */
const triesByItself = 3

const shown = (pack: FoodPack | undefined): PackShown | null => (pack ? { source: pack.source, foods: pack.foods, made: pack.made } : null)
const packOf = (packs: FoodPack[] | undefined, source: RefSource | undefined) => packs?.find((pack) => pack.source === source)

/**
 * What is asked of it is started, not waited for: the requests that ask have their turn (../turns.ts), and the last
 * step of the work, a new database put into use, waits for one.
 */
export class FoodPacks {
  readonly #tools: PackTools
  readonly #now: () => number
  #state: State = { used: null, job: null, failed: null, manifest: null }
  #open: { db: FoodsDatabase; close: () => void } | null = null
  #work: Work | null = null
  /** Asked for while other work is under way: started after it. */
  #next: (() => void) | null = null
  #list: { reading: Promise<void> | null; at: number; problem: PackProblem | null } = { reading: null, at: -Infinity, problem: null }
  #genericTriedAt = -Infinity
  #untidy = false
  #closed = false

  constructor(tools: PackTools) {
    this.#tools = tools
    this.#now = tools.now ?? Date.now
  }

  /** The database in use, for the food routes (FoodOptions.store). */
  readonly get = () => this.#open?.db ?? null

  /** Takes up what is there from before, and the work of a page closed too early if its downloads were done. */
  async start() {
    this.#state = { ...this.#state, ...((await this.#tools.store.read()) as State | undefined) }
    const { job } = this.#state
    await this.#openUsed()
    if (job) {
      const { what, country, packs, tries } = job
      if (tries < triesByItself && (await this.#allHere(packs))) return this.#run(job)
      // (The generic foods are seen to by follow.)
      await this.#save({ job: null, failed: what === 'generic' ? null : { what, country, packs, problem: 'interrupted' } })
    }
    void this.#tidy()
  }

  async #openUsed() {
    const { used } = this.#state
    if (!used || this.#open) return
    try {
      this.#open = await this.#tools.databases.open(used.id)
    } catch (error) {
      console.error('The food database could not be opened:', error)
    }
  }

  /**
   * Lets go of the database and stops the work, which the next start takes up: often another tab's, at once
   * (../tabs.ts). Let go of is not failed, so it counts as no try.
   */
  async close() {
    const work = this.#work
    this.#closed = true
    this.#next = null
    work?.stop()
    this.#work = null
    this.#open?.close()
    this.#open = null
    if (!work) return
    const { what, country, packs, tries } = work.note
    if (work.note === this.#state.job) await this.#save({ job: { ...work.note, tries: Math.max(0, tries - 1) } })
    // (Its packs were still being looked up. The generic foods are seen to by follow.)
    else if (what !== 'generic') await this.#save({ failed: { what, country, packs, problem: 'interrupted' } })
  }

  /**
   * Sees to it that the foods are the food country's: called often. A country picked anew gets its generic foods, and
   * the last one's foods go once those are there, or at once when it has none.
   */
  async follow(country: FoodCountry) {
    if (this.#closed) return
    if (this.#untidy) void this.#tidy()
    if (this.#work && this.#work.note.country !== country.code) await this.cancel()
    if (this.#work) return
    if (this.#state.failed && this.#state.failed.country !== country.code) await this.#save({ failed: null })
    const { used, failed, manifest } = this.#state
    const generic = packOf(used?.packs, country.generic)
    // (Files held for a moment more at the start: tried once again, before the generic foods are made anew without them.)
    if (used?.country === country.code) await this.#openUsed()
    if (used?.country === country.code && !country.generic) return
    if (used?.country === country.code && generic && this.#open) {
      // (Newer ones come with newer products, which the person is asked about; alone they are small, and just come.)
      const listed = packOf(manifest?.packs, country.generic)
      if (packOf(used.packs, 'off') || !listed || listed.version === generic.version) return
    }
    if (!country.generic) {
      if (used) this.#run({ what: 'removal', country: country.code, packs: [], tries: 0 })
      return
    }
    if (failed?.what === 'generic' && this.#now() - this.#genericTriedAt < 60_000) return
    this.#genericTriedAt = this.#now()
    this.#prepare('generic', country, [country.generic])
  }

  /** Fetches the country's products, or their newer pack, with its generic foods. */
  addProducts(country: FoodCountry) {
    if (this.#work?.note.what === 'products') return // (asked in two tabs, or a call sent again)
    this.#after(() => this.#prepare('products', country, [country.generic, 'off']))
  }

  /** Takes the products out again: a database of the generic foods alone, or none. */
  removeProducts(country: FoodCountry) {
    // (The generic pack in use, rather than the newest: it is still in the store.)
    const generic = packOf(this.#state.used?.packs, country.generic)
    const note: Noted = { what: 'removal', country: country.code, packs: generic ? [generic] : [], tries: 0 }
    this.#after(() => (generic || !country.generic ? this.#run(note) : this.#prepare('removal', country, [country.generic])))
  }

  /** Stops the work under way, or forgets that the last failed; with what it downloaded. */
  async cancel() {
    this.#next = null
    this.#work?.stop()
    this.#work = null
    await this.#save({ job: null, failed: null })
    void this.#tidy()
  }

  status(country: FoodCountry): FoodPacksStatus {
    void this.#readList()
    const { used, failed, manifest } = this.#state
    const packs = used?.country === country.code && this.#open ? used.packs : undefined
    const offered = manifest?.packs.find((pack) => pack.source === 'off' && pack.country === country.code)
    const products = packOf(packs, 'off')
    return {
      country: { code: country.code, name: country.name, generic: country.generic ?? null },
      generic: shown(packOf(packs, country.generic)),
      products: shown(products),
      offer: offered ? { ...shown(offered)!, bytes: offered.bytes, room: offered.foods * bytesPerFood } : null,
      list: manifest ? 'read' : (this.#list.problem ?? 'reading'),
      update: !!offered && !!products && offered.file !== products.file && offered.made >= products.made,
      running: this.#work && { ...this.#work.at },
      failed: failed?.country === country.code ? { what: failed.what, problem: failed.problem } : null,
    }
  }

  async #save(change: Partial<State>) {
    this.#state = { ...this.#state, ...change }
    try {
      await this.#tools.store.write(this.#state)
    } catch (error) {
      console.error('The state of the foods could not be saved:', error)
    }
  }

  async #allHere(packs: FoodPack[]) {
    const files = await this.#tools.store.files()
    return packs.every(({ file }) => files.includes(file))
  }

  /** Reads the site's list, unless it was read this hour, or could not be a moment ago; anew: whenever. */
  #readList(anew = false): Promise<void> {
    const { at, problem, reading } = this.#list
    if (reading) return reading
    if (this.#closed || (!anew && this.#now() - at < (problem ? 10_000 : hour))) return Promise.resolve()
    this.#list.reading = this.#tools
      .manifest()
      .then(async (manifest) => {
        if (manifest.format !== packFormat) throw new FillError('newer')
        this.#list.problem = null
        await this.#save({ manifest })
      })
      .catch((error) => void (this.#list.problem = problemOf(error)))
      .finally(() => Object.assign(this.#list, { reading: null, at: this.#now() }))
    return this.#list.reading
  }

  /** start, now or after the work under way. */
  #after(start: () => void) {
    if (this.#work) this.#next = start
    else start()
  }

  /** Runs work with the packs the site's list names now; without a connection, with those here from the last try. */
  #prepare(what: Noted['what'], country: FoodCountry, sources: (RefSource | undefined)[]) {
    this.#run({ what, country: country.code, packs: [], tries: 0 }, async () => {
      await this.#readList(true)
      const { problem } = this.#list
      const packs = sources.flatMap((source) => {
        if (!source) return []
        const pack = this.#state.manifest?.packs.find((pack) => pack.source === source && (source !== 'off' || pack.country === country.code))
        if (!pack) throw new FillError(problem ?? 'gone')
        return pack
      })
      if (problem && !(await this.#allHere(packs))) throw new FillError(problem)
      return packs
    })
  }

  /** Does the work noted; packsFor: finds its packs first. */
  #run(note: Noted, packsFor?: () => Promise<FoodPack[]>) {
    let stopFill = () => {}
    const id = `${note.country.toLowerCase()}-${this.#now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const at: PackWork = { what: note.what, step: 'download', done: 0, total: 0 }
    const work: Work = { id, note, at, stopped: false, stop: () => ((work.stopped = true), stopFill()) }
    this.#work = work

    const go = async () => {
      if (packsFor) note.packs = await packsFor()
      if (work.stopped) return
      const { used } = this.#state
      const files = (packs: FoodPack[]) => packs.map(({ file }) => file).join()
      if (this.#open && used?.country === note.country && files(used.packs) === files(note.packs)) return this.#save({ job: null, failed: null })
      note.tries++
      await this.#save({ job: note, failed: null })
      if (!note.packs.length) return this.#use(work, null)
      await this.#roomFor(note.packs)
      if (work.stopped) return
      const filling = this.#tools.fill({ id, country: note.country, packs: note.packs }, (step) => Object.assign(at, step))
      stopFill = filling.stop
      await filling.done
      if (!work.stopped) await this.#use(work, { id, country: note.country, packs: note.packs })
    }
    go()
      .catch(async (error) => {
        if (work.stopped) return
        console.error('The foods could not be filled in:', error)
        const { what, country, packs } = note
        await this.#save({ job: null, failed: { what, country, packs, problem: problemOf(error) } })
      })
      .finally(() => {
        if (work.stopped) return
        this.#work = null
        void this.#tidy()
        this.#next?.()
        this.#next = null
      })
  }

  /** Throws noRoom when the browser says it won't hold the packs' database. */
  async #roomFor(packs: FoodPack[]) {
    const room = await this.#tools.room?.()
    const files = await this.#tools.store.files()
    const needed = packs.reduce((sum, pack) => sum + pack.foods * bytesPerFood + (files.includes(pack.file) ? 0 : pack.bytes), 0)
    if (room !== undefined && room < needed) throw new FillError('noRoom')
  }

  /** Puts the database work filled into use, or none, in place of the one before. */
  async #use(work: Work, used: State['used']) {
    const opened = used && (await this.#tools.databases.open(used.id))
    let put = false
    try {
      await this.#tools.between(async () => {
        if (work.stopped) return
        this.#open?.close()
        this.#open = opened
        put = true
      })
    } finally {
      if (!put) opened?.close()
    }
    if (put) await this.#save({ used, job: null, failed: null })
  }

  /**
   * Deletes the databases and packs that nothing needs any more; what another worker still holds goes the next time.
   * The generic pack in use stays, to take the products out without a connection.
   */
  async #tidy() {
    const { databases, store } = this.#tools
    this.#untidy = false
    try {
      const needed = () => {
        const { used, job, failed } = this.#state
        const packs = [...(job?.packs ?? []), ...(failed?.packs ?? []), ...(used?.packs.filter(({ source }) => source !== 'off') ?? [])]
        return packs.map(({ file }) => file)
      }
      // (Once closed, what is needed is for the next worker to say.)
      for (const file of await store.files()) if (!this.#closed && !needed().includes(file)) await store.drop(file)
      for (const id of await databases.ids()) {
        if (this.#closed) return
        if (id === this.#state.used?.id || id === this.#work?.id) continue
        await databases.remove(id).catch(() => (this.#untidy = true))
      }
    } catch (error) {
      console.error('Old foods could not be cleared away:', error)
    }
  }
}
