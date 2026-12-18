// The food import run by the server (docs/reference.md, "Food data"): one at a time, in a child process (import-child.ts) with
// its own heap limit and a low priority, so the server's memory stays small and the app keeps answering from the old
// foods.db until import.ts renames the new one into place (the store picks it up by its stat()).
// GET/POST /api/foods/import; the triggers (first start, monthly) are in import-schedule.ts.
import type { Express } from 'express'
import { fork } from 'node:child_process'
import { readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { setPriority } from 'node:os'
import path from 'node:path'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { countryNameOf, type FoodCountry } from './countries.ts'
import { countryOfMeta, readMeta } from './database.ts'
import type { ImportProgress } from './import.ts'
import { openFoodsStore } from './store.ts'
import { t } from '../../shared/i18n/index.ts'
import type { Locale } from '../../shared/locale.ts'
import { requireAdmin } from '../auth/guards.ts'
import { withLocale } from '../settings/request-locale.ts'

export type ImportTrigger = 'first-start' | 'schedule' | 'country' | 'manual'

/** FOOD_IMPORT: auto (all triggers), manual (only from the app: Rebuild now, country change), off (never from the app). */
export type ImportMode = 'auto' | 'manual' | 'off'

/** GET /api/foods/import. The progress fields are those of the running (or last) import. */
export type ImportStatus = {
  state: 'idle' | 'running' | 'failed'
  mode: ImportMode
  country?: { code: string; name: string } // the country being (or last) imported
  stage?: ImportProgress['stage']
  bytes?: number
  totalBytes?: number
  products?: number
  kept?: number
  startedAt?: string
  finishedAt?: string
  error?: string
  lastSuccessAt?: string // imported_at of the current foods.db (also when the CLI built it)
  trigger?: ImportTrigger
}

/** What the child sends (import-child.ts). */
export type ChildMessage =
  { type: 'progress'; progress: ImportProgress } | { type: 'done'; counts: Record<string, number>; maxRssMb: number } | { type: 'failed'; error: string }

/** What the child is asked to do: importFoods() options as JSON (options: sources and row minimums, for tests). */
export type ImportJob = { out: string; country: string; options?: Record<string, unknown> }

/** The child process as far as the runner uses it (a ChildProcess, or a fake in tests). */
export type ImportChild = {
  // 'message' (ChildMessage), 'exit' (code, signal), 'error' (Error: could not be started)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as ChildProcess's own listeners are typed
  on(event: string, listener: (...args: any[]) => void): unknown
  kill(signal?: NodeJS.Signals): boolean
}

export type LaunchImport = (job: ImportJob) => ImportChild

/** The current foods.db, as far as the triggers need it; null when there is none (or it can't be read). */
export type FoodsDbInfo = { country: string; importedAt: string | null }

const childScript = join(import.meta.dirname, 'import-child.ts')

// The child's V8 heap: the import peaks at ~170 MB RSS for the OFF part (docs/reference.md), plus the FTS index build; the
// server keeps its own, smaller limit (NODE_OPTIONS), which the child must not inherit.
const childHeapMb = 384

/** NODE_OPTIONS without --max-old-space-size (the server's limit), keeping anything else. */
export const withoutHeapLimit = (options = '') =>
  options
    .replace(/--max-old-space-size=\S*/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Forks import-child.ts with its own heap limit and nice 10, so the rest of the machine comes first. */
export const forkImport: LaunchImport = (job) => {
  const child = fork(childScript, [JSON.stringify(job)], {
    execArgv: [`--max-old-space-size=${childHeapMb}`], // not the server's (e.g. --watch in development)
    env: { ...process.env, NODE_OPTIONS: withoutHeapLimit(process.env.NODE_OPTIONS) },
    serialization: 'json',
  })
  try {
    // Set before node has started its threads (they inherit it). Lowering one's own child's priority is always
    // allowed on Linux; anything else (another OS, a sandbox) just runs it at normal priority.
    if (child.pid) setPriority(child.pid, 10)
  } catch {
    // Normal priority, then.
  }
  return child
}

// An import that takes this long hangs (a stalled download): it is stopped, so the lock is never held for good.
const defaultTimeoutMs = 2 * 60 * 60_000

export type RunnerOptions = {
  out: string // foods.db
  mode?: ImportMode // default auto
  launch?: LaunchImport // default forkImport
  importOptions?: Record<string, unknown> // passed to importFoods() in the child (tests: fixtures and row minimums)
  database?: () => FoodsDbInfo | null // default: the meta data of `out`
  log?: (message: string) => void
  // ntfy, for failures nobody was watching: message makes the text in the locale it is called in (each admin's own)
  notify?: (message: () => { title: string; text: string }) => unknown
  locale?: () => Locale // of the failure texts (status and ntfy): the stored language; default en-GB
  now?: () => Date
  timeoutMs?: number
}

// The last import, kept next to foods.db (foods.db.import.json) so a failure is still shown after a restart, and the
// schedule knows when it last tried. It is a record, not a lock: the lock is in memory (one server process), so a
// crash can't leave it held. A record without finishedAt is an import the server didn't see end (stopped or crashed
// with it; the child quits when the server goes away): it counts as failed.
type LastImport = { trigger: ImportTrigger; country: string; startedAt: string; finishedAt?: string; error?: string }

/** foods.db meta data, read again only when the file changed (the store compares its stat()). */
function foodsDbInfo(path: string) {
  const store = openFoodsStore(path)
  const infos = new WeakMap<DatabaseSync, FoodsDbInfo>()
  return () => {
    const db = store.get()
    if (!db) return null
    if (!infos.has(db)) {
      const meta = readMeta(db)
      infos.set(db, { country: countryOfMeta(meta), importedAt: meta.imported_at ?? null })
    }
    return infos.get(db)!
  }
}

/**
 * One food import at a time, in a child process. start() answers { started: false } while one runs (or when imports
 * are off); a country change while one runs for another country stops it and starts the new one.
 */
export function createFoodImportRunner(options: RunnerOptions) {
  const { out, mode = 'auto', launch = forkImport, log = console.log, now = () => new Date() } = options
  const database = options.database ?? foodsDbInfo(out)
  const recordPath = `${out}.import.json`
  // The texts of a failure are made without a request: in the stored language (they are kept in the record as made).
  const inLocale = <T>(fn: () => T) => withLocale(options.locale?.() ?? 'en-GB', fn)
  let status: Omit<ImportStatus, 'mode' | 'lastSuccessAt'> = restore()
  let child: ImportChild | null = null
  let next: { trigger: ImportTrigger; country: FoodCountry } | null = null

  function restore(): typeof status {
    let record: LastImport
    try {
      record = JSON.parse(readFileSync(recordPath, 'utf8'))
    } catch {
      return { state: 'idle' } // none yet (or unreadable)
    }
    const country = { code: record.country, name: countryNameOf(record.country) }
    if (!record.finishedAt) {
      record = { ...record, finishedAt: now().toISOString(), error: inLocale(() => t().foodImport.interrupted) }
      removeLeftovers()
      save(record)
    }
    const { trigger, startedAt, finishedAt, error } = record
    return { state: error ? 'failed' : 'idle', country, trigger, startedAt, finishedAt, ...(error && { error }) }
  }

  function save(record: LastImport) {
    try {
      writeFileSync(`${recordPath}.new`, JSON.stringify(record))
      renameSync(`${recordPath}.new`, recordPath)
    } catch (error) {
      log(`food import: could not save ${recordPath}: ${(error as Error).message}`)
    }
  }

  // import.ts's temporary files, left behind when its process was killed (its own clean-up didn't run)
  function removeLeftovers() {
    for (const suffix of ['.new', '.bls-download', '.bls-sheet']) rmSync(`${out}${suffix}`, { force: true })
    // the USDA zips: foods.db.usda-download-0, -1, …
    const dir = path.dirname(out)
    const prefix = `${path.basename(out)}.usda-download-`
    for (const name of readdirSync(dir)) if (name.startsWith(prefix)) rmSync(path.join(dir, name), { force: true })
  }

  function run(trigger: ImportTrigger, country: FoodCountry) {
    const startedAt = now().toISOString()
    status = { state: 'running', country: { code: country.code, name: country.name }, trigger, startedAt }
    save({ trigger, country: country.code, startedAt })
    log(`food import: started for ${country.name} (${trigger})`)
    let done: Extract<ChildMessage, { type: 'done' }> | null = null
    let failure: string | null = null
    let ended = false
    let timedOut = false
    const started = Date.now()
    const current = launch({ out, country: country.code, options: options.importOptions })
    child = current
    const timeoutMs = options.timeoutMs ?? defaultTimeoutMs
    const timer = setTimeout(() => {
      timedOut = true
      current.kill('SIGKILL')
    }, timeoutMs)
    timer.unref?.()

    current.on('message', (message: ChildMessage) => {
      if (message.type === 'progress') status = { ...status, ...progressOf(message.progress) }
      else if (message.type === 'done') done = message
      else if (message.type === 'failed') failure = message.error
    })
    current.on('error', (error: Error) => inLocale(() => end(t().foodImport.notStarted(error.message))))
    current.on('exit', (code: number | null, signal: string | null) =>
      inLocale(() => {
        if (done && code === 0) return end(null)
        if (failure) return end(failure)
        if (timedOut) return end(t().foodImport.timedOut(Math.round(timeoutMs / 60_000)))
        end(signal ? t().foodImport.stopped(signal, signal === 'SIGKILL') : t().foodImport.exitCode(code))
      }),
    )

    function end(error: string | null) {
      if (ended) return
      ended = true
      clearTimeout(timer)
      child = null
      const finishedAt = now().toISOString()
      if (next) {
        // replaced by an import for another country: no failure to report, the new one starts now
        removeLeftovers()
        const { trigger: nextTrigger, country: nextCountry } = next
        next = null
        log(`food import: stopped for ${status.country?.name}, the food country changed`)
        return run(nextTrigger, nextCountry)
      }
      save({ trigger, country: country.code, startedAt, finishedAt, ...(error !== null && { error }) })
      if (error === null) {
        status = { ...status, state: 'idle', stage: 'done', finishedAt }
        const seconds = Math.round((Date.now() - started) / 1000)
        log(`food import: done in ${seconds} s${done?.maxRssMb ? `, peak memory ${done.maxRssMb} MB` : ''}`)
        return
      }
      removeLeftovers()
      status = { ...status, state: 'failed', finishedAt, error }
      log(`food import failed: ${error}`)
      // Nobody watched an automatic one: tell them (ntfy, when the reminders are on). It is tried again the next night.
      if (options.notify && (trigger === 'schedule' || trigger === 'first-start')) {
        Promise.resolve()
          .then(() => options.notify!(() => ({ title: t().foodImport.failedTitle, text: t().foodImport.failedText(error) })))
          .catch((sendError) => log(`food import: could not send the failure notification: ${(sendError as Error).message}`))
      }
    }
  }

  return {
    mode,
    database,

    /** Starts an import of country unless one runs (or imports are off). */
    start(trigger: ImportTrigger, country: FoodCountry): { started: true } | { started: false; reason: 'running' | 'off' } {
      if (mode === 'off') return { started: false, reason: 'off' }
      if (child) {
        // The running import is for a country that is no longer wanted: stop it, the new one follows (end()). While a
        // stopped one still ends, the newest change is the one that follows (changed back: that country again).
        const wanted = next?.country ?? status.country
        if (trigger === 'country' && wanted?.code !== country.code) {
          if (!next) child.kill('SIGTERM')
          next = { trigger, country }
          return { started: true }
        }
        return { started: false, reason: 'running' }
      }
      run(trigger, country)
      return { started: true }
    },

    status(): ImportStatus {
      const lastSuccessAt = database()?.importedAt ?? undefined
      return { ...status, mode, ...(lastSuccessAt && { lastSuccessAt }) }
    },
  }
}

export type FoodImportRunner = ReturnType<typeof createFoodImportRunner>

/**
 * The status fields of a child's progress message. The numbers come while the OFF export is read; a new stage
 * without numbers clears them, except the index and done stages, which keep what was read and kept.
 */
export function progressOf(progress: ImportProgress): Partial<ImportStatus> {
  const { stage, bytes, totalBytes, products, kept } = progress
  if (bytes !== undefined || products !== undefined) return { stage, bytes, totalBytes: totalBytes ?? undefined, products, kept }
  if (stage === 'index' || stage === 'done') return { stage }
  return { stage, bytes: undefined, totalBytes: undefined, products: undefined, kept: undefined }
}

/**
 * GET /api/foods/import → ImportStatus; POST { trigger?: 'manual' | 'country' } starts one (202), 409 while one
 * runs or when imports are off (FOOD_IMPORT=off). country: the food country in force. Without a runner (tests,
 * or no foods.db path) the import is off.
 */
export function registerFoodImportRoutes(app: Express, runner: FoodImportRunner | undefined, country: () => FoodCountry | Promise<FoodCountry>) {
  app.get('/api/foods/import', (_req, res) => {
    res.json(runner?.status() ?? { state: 'idle', mode: 'off' })
  })

  app.post('/api/foods/import', requireAdmin, async (req, res) => {
    const trigger: ImportTrigger = req.body?.trigger === 'country' ? 'country' : 'manual'
    const result = runner?.start(trigger, await country()) ?? { started: false, reason: 'off' }
    if (result.started) return res.status(202).json(runner!.status())
    const error = result.reason === 'off' ? t().foodImport.off : t().foodImport.running
    res.status(409).json({ error, ...(runner?.status() ?? { state: 'idle', mode: 'off' }) })
  })
}
