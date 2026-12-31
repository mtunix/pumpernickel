// The backup file and the way back from it (docs/reference/standalone.md, "Backup and restore"), on SQLite's own
// connections. The file is a training.db as a server has it. A restore works on a copy in memory until that has passed
// every check, was brought up to date and has answered; then SQLite copies it over the present database in one
// transaction (replace), so at any moment the browser's file is wholly the old one or wholly the new one.
import type { Database, Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import type { Contents, Preview, Refusal } from '../client/data/backup.ts'
import { signInEntities, signInKeys } from '../server/auth/entities.ts'
import { foodCountries } from '../server/food-data/countries.ts'
import { foodCountryKey } from '../server/food-data/country.ts'
import type { Orm } from '../server/platform/orm.ts'
import { localDate } from '../shared/dates.ts'
import { standaloneApp } from './app.ts'
import { openDatabase, unknownMigrations } from './database.ts'
import { wasmDialect } from './wasm-sqlite.ts'

type Sqlite = Pick<Sqlite3Static, 'capi' | 'wasm' | 'oo1'>
type Restore = { file: Blob; id: string }
type RestoreOptions = { damaged?: boolean; room?: Room }

/** A file that can't be restored, and why. */
class BackupRefused extends Error {
  readonly refusal: Refusal
  constructor(why: Refusal | Exclude<Refusal['refused'], 'people' | 'noRoom'>) {
    const refusal = typeof why === 'string' ? { refused: why } : why
    super(`This file can't be restored: ${refusal.refused}`)
    this.refusal = refusal
  }
}

/** The instance's setting that says when the last backup was made (server/settings/settings.ts); it is in the file too. */
const madeAtKey = 'backed_up_at'

const tablesOf = (db: Database) => db.selectValues("SELECT name FROM sqlite_schema WHERE type = 'table'") as string[]
const count = (db: Database, table: string) => Number(db.selectValue(`SELECT count(*) FROM ${table}`))

/** The tables with a day's data; what is planned or worked out from others doesn't count. */
const dayTables = ['set_logs', 'diary_entries', 'weights', 'waist', 'activities', 'day_notes', 'day_efforts', 'supplement_intake']
const days = dayTables.map((table) => `SELECT date FROM ${table}`).join(' UNION ')

/** A setting of the instance's, a text. */
function settingOf(db: Database, key: string) {
  const value = db.selectValue('SELECT value FROM instance_settings WHERE key = ?', key) as string | undefined
  return value === undefined ? undefined : (JSON.parse(value) as string)
}
const setSetting = (db: Database, key: string, value: string) =>
  db.exec({
    sql: 'INSERT INTO instance_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
    bind: [key, JSON.stringify(value)],
  })

const madeAtOf = (db: Database) => settingOf(db, madeAtKey)
/** The same; none when it is later than now: the clock was ahead then, and no reminder would come until that day. */
const pastMadeAtOf = (db: Database, now: Date) => {
  const madeAt = madeAtOf(db)
  return madeAt && Date.parse(madeAt) <= now.getTime() ? madeAt : undefined
}
const setMadeAt = (db: Database, madeAt: string) => setSetting(db, madeAtKey, madeAt)

/** The food country picked in db, if one is and this version knows it. */
function foodCountryOf(db: Database) {
  const picked = foodCountries.find(({ code }) => code === settingOf(db, foodCountryKey))
  return picked && { code: picked.code, name: picked.name }
}

/** What db holds, in numbers. */
export function contentsOf(db: Database): Contents {
  const [from, to, n] = db.selectArray(`SELECT min(date), max(date), count(*) FROM (${days})`) as [string | null, string | null, number]
  return {
    madeAt: madeAtOf(db),
    from: from ?? undefined,
    to: to ?? undefined,
    days: Number(n),
    sets: Number(db.selectValue('SELECT coalesce(sum(sets_done), 0) FROM set_logs')),
    entries: count(db, 'diary_entries'),
    weighIns: count(db, 'weights'),
    foodCountry: foodCountryOf(db),
  }
}

/** A backup is due with this many days logged since the last one, and that one this many days old (or none made yet). */
const due = { newDays: 7, afterDays: 30 }

/** The last backup, how many days up to today were logged since, and whether another is due. */
export function backupState(db: Database, now = new Date()) {
  const madeAt = pastMadeAtOf(db, now)
  const newDays = Number(
    db.selectValue(`SELECT count(*) FROM (${days}) WHERE date > ? AND date <= ?`, [madeAt ? localDate(new Date(madeAt)) : '', localDate(now)]),
  )
  const old = !madeAt || now.getTime() - Date.parse(madeAt) >= due.afterDays * 86_400_000
  return { madeAt, newDays, due: old && newDays >= due.newDays }
}

/** Copies everything of from over to, in one transaction of SQLite's. Throws when it can't, and to is as it was. */
function copyInto({ capi }: Sqlite, to: Database, from: Database) {
  const backup = capi.sqlite3_backup_init(to, 'main', from, 'main')
  if (!backup) throw new Error(capi.sqlite3_errmsg(to))
  const copied = capi.sqlite3_backup_step(backup, -1)
  const ended = capi.sqlite3_backup_finish(backup) // (rolls back unless every page was copied)
  if (copied !== capi.SQLITE_DONE || ended) throw new Error(`${capi.sqlite3_js_rc_str(ended || copied)}: ${capi.sqlite3_errmsg(to)}`)
}

const personOf = (db: Database) => db.selectValue('SELECT id FROM users') as string

/** Whether id is the person of db's data; not when it can't be read. */
function isOf(db: Database, id: string) {
  try {
    return personOf(db) === id
  } catch {
    return false
  }
}

/**
 * Puts next in place of live, or throws, and live is as it was. The switch is the moment SQLite removes its journal; an
 * error after that (the browser's files need three more writes) is none: live is next already, and stays it. damaged:
 * live can't be read, so its size and first page count for nothing.
 */
export function replace(sqlite3: Sqlite, live: Database, next: Database, { damaged = false } = {}) {
  const { capi } = sqlite3
  const reset = (on: 0 | 1) => capi.sqlite3_db_config(live, capi.SQLITE_DBCONFIG_RESET_DATABASE, on, 0)
  try {
    if (damaged) reset(1)
    try {
      copyInto(sqlite3, live, next)
    } finally {
      if (damaged) reset(0)
    }
  } catch (error) {
    if (!isOf(live, personOf(next))) throw error
  }
}

/**
 * Takes out what is no data of the person's: how they signed in to the server a file is from (its password hashes,
 * sessions, tokens and keys), and the answers kept for changes sent twice. VACUUM, as deleted rows stay readable in a
 * file until then.
 */
function withoutSignIn(db: Database) {
  for (const table of ['idempotency_keys', ...signInEntities.map((entity) => entity.meta.tableName)]) db.exec(`DELETE FROM ${table}`)
  db.exec("UPDATE users SET password_hash = NULL, switch_pin_hash = NULL, role = 'admin', disabled_at = NULL, delete_after = NULL")
  for (const key of signInKeys) db.exec({ sql: 'DELETE FROM instance_settings WHERE key = ?', bind: [key] })
  db.exec('VACUUM')
}

/** The backup file: a copy of live as it is between two requests. It says when it was made; live only learns it by keepMadeAt. */
export function makeBackup(sqlite3: Sqlite, live: Database, madeAt = new Date().toISOString()) {
  const copy = new sqlite3.oo1.DB(':memory:')
  try {
    copyInto(sqlite3, copy, live)
    setMadeAt(copy, madeAt)
    withoutSignIn(copy)
    return { bytes: sqlite3.capi.sqlite3_js_db_export(copy), madeAt, person: personOf(live) }
  } finally {
    copy.close()
  }
}

/** Notes in live that the person has the backup made at madeAt; not when a later one is, or it was of data replaced since (person). */
export function keepMadeAt(live: Database, { madeAt, person }: { madeAt: string; person: string }, now = new Date()) {
  if (isOf(live, person) && madeAt > (pastMadeAtOf(live, now) ?? '')) setMadeAt(live, madeAt)
}

/** The database in bytes, opened in memory; a file that is no database is refused. */
function inMemory({ capi, wasm, oo1 }: Sqlite, file: Uint8Array): Database {
  if (new TextDecoder().decode(file.subarray(0, 16)) !== 'SQLite format 3\0' || file.length < 512) throw new BackupRefused('notABackup')
  const bytes = file.slice()
  bytes.fill(1, 18, 20) // (a server's file writes ahead, WAL, which a database in memory can't: as importDb does it)
  const db = new oo1.DB(':memory:')
  const { SQLITE_DESERIALIZE_FREEONCLOSE, SQLITE_DESERIALIZE_RESIZEABLE } = capi
  const at = wasm.allocFromTypedArray(bytes)
  const opened = capi.sqlite3_deserialize(db, 'main', at, bytes.length, bytes.length, SQLITE_DESERIALIZE_FREEONCLOSE | SQLITE_DESERIALIZE_RESIZEABLE)
  if (opened) {
    db.close()
    throw new Error(capi.sqlite3_js_rc_str(opened))
  }
  return db
}

/** Refuses a database with a fault of its own, or with a row whose parent row is not there. */
function mustBeSound(db: Database) {
  if (db.selectValue('PRAGMA integrity_check(1)') !== 'ok' || db.selectValues('PRAGMA foreign_key_check').length) throw new BackupRefused('damaged')
}

type Item = { type: string; name: string; sql: string | null }

/**
 * The tables, indexes, triggers and views of db, without the spaces and quotes in which their SQL may differ (after a
 * table was made again), nor MikroORM's own table, whose form is MikroORM's to change.
 */
const schemaOf = (db: Database) =>
  (db.selectObjects("SELECT type, name, sql FROM sqlite_schema WHERE tbl_name <> 'mikro_orm_migrations'") as Item[]).map(
    ({ type, name, sql }) => `${type} ${name} ${(sql ?? '').replace(/[`"]/g, '').replace(/\s+/g, ' ')}`,
  )

let ours: Promise<string[]> | undefined
/** The schema the migrations make, once worked out. A server's file of any age ends with it (legacy-schema.ts sees to it). */
const ourSchema = (sqlite3: Sqlite) =>
  (ours ??= (async () => {
    const db = new sqlite3.oo1.DB(':memory:')
    const orm = await openDatabase(wasmDialect(sqlite3, db))
    try {
      return schemaOf(db)
    } finally {
      await orm.close()
    }
  })())

/**
 * Refuses a database, brought up to date, whose tables or indexes are not as this app makes them, or that has triggers
 * or views, which it never makes: changed by hand, it could take entries later and not keep them.
 */
async function mustBeWhole(sqlite3: Sqlite, db: Database) {
  const has = schemaOf(db)
  if (has.some((item) => /^(trigger|view) /.test(item)) || (await ourSchema(sqlite3)).some((item) => !has.includes(item))) throw new BackupRefused('damaged')
}

/** Refuses a database that isn't this app's, one person's, and of a version this one knows. */
function mustBeOurs(db: Database) {
  const tables = tablesOf(db)
  if (!tables.includes('set_logs')) throw new BackupRefused('notABackup')
  if (!tables.includes('mikro_orm_migrations')) throw new BackupRefused('older') // (a server adopts it: legacy-schema.ts)
  const run = db.selectValues('SELECT name FROM mikro_orm_migrations') as string[]
  if (unknownMigrations(run).length) throw new BackupRefused('newer')
  const people = tables.includes('users') ? count(db, 'users') : 1 // (before there were accounts)
  if (people !== 1) throw people ? new BackupRefused({ refused: 'people', people }) : new BackupRefused('damaged')
}

/**
 * Gives the one person of db another id, here and in every row of theirs. Whatever a page still holds of the data
 * before (what waits to be sent, saved answers, a change on its way) is kept and sent under the id before, so the app
 * refuses it (server/auth/guards.ts requirePerson), also when the file is a backup of this very browser.
 */
function asSomeoneNew(db: Database, id: string) {
  db.exec('PRAGMA foreign_keys = OFF')
  db.transaction(() => {
    for (const table of tablesOf(db))
      for (const column of db.selectValues(`SELECT "from" FROM pragma_foreign_key_list(?) WHERE "table" = 'users'`, table) as string[])
        db.exec({ sql: `UPDATE ${table} SET ${column} = ? WHERE ${column} IS NOT NULL`, bind: [id] })
    db.exec({ sql: 'UPDATE users SET id = ?', bind: [id] })
    db.exec({ sql: "UPDATE instance_settings SET value = ? WHERE key = 'device_data_owner'", bind: [JSON.stringify(id)] })
  })
  db.exec('PRAGMA foreign_keys = ON')
}

/** Asks an app on orm for everything it has: a database that can't answer that is refused. */
async function mustAnswer(orm: Orm) {
  const { answer } = standaloneApp(orm, { version: 'backup' })
  for (const url of ['/api/me', '/api/settings', '/api/export.json']) {
    const { status } = await answer({ method: 'GET', url, headers: {}, body: undefined })
    if (status !== 200) throw new BackupRefused('damaged')
  }
}

/**
 * Opens a backup file in memory, ready to take the place of the present database: checked, brought up to date, without
 * the server's sign-in, its person someone new (id), and it has answered. Throws BackupRefused. close it afterwards.
 */
export async function openBackup(sqlite3: Sqlite, file: Uint8Array, id: string = crypto.randomUUID()) {
  const db = inMemory(sqlite3, file)
  let orm: Orm | undefined
  try {
    mustBeSound(db)
    mustBeOurs(db)
    orm = await openDatabase(wasmDialect(sqlite3, db)) // (the migrations it hasn't had, then what every start does)
    await mustBeWhole(sqlite3, db)
    const contents = contentsOf(db)
    asSomeoneNew(db, id)
    withoutSignIn(db)
    // (A file that doesn't say when it was made, a server's: all that is here from now on is in it.)
    if (!contents.madeAt) setMadeAt(db, new Date().toISOString())
    mustBeSound(db)
    await mustAnswer(orm)
    return { db, contents, close: () => orm!.close() }
  } catch (error) {
    await orm?.close()
    if (db.isOpen()) db.close()
    if (error instanceof BackupRefused || (error as { resultCode?: number }).resultCode === sqlite3.capi.SQLITE_NOMEM) throw error
    console.error('The backup could not be opened:', error)
    throw new BackupRefused('damaged')
  }
}

/** Runs work, or answers with why the file was refused. */
async function orRefusal<T>(work: () => Promise<T>): Promise<T | Refusal> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof BackupRefused) return error.refusal
    throw error
  }
}

const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer())

/** The bytes the browser still lets the app write, if it says (open.ts roomLeft). */
type Room = () => Promise<number | undefined>

/**
 * Refuses next when the browser has no room for it: for its pages, and the journal, which takes those of live. What the
 * foods take (foods/) is in the browser's count.
 */
async function mustFit(live: Database, next: Database, room: Room) {
  const size = (db: Database) => Number(db.selectValue('PRAGMA page_count')) * Number(db.selectValue('PRAGMA page_size'))
  let bytes = size(next)
  try {
    bytes += size(live)
  } catch {
    // (Not to be read, so nothing of it is kept.)
  }
  const left = await room().catch(() => undefined)
  if (left !== undefined && left < bytes) throw new BackupRefused({ refused: 'noRoom', bytes })
}

const unknownRoom: Room = async () => undefined

/**
 * Whether bytes are a database that writes ahead (WAL, which a file of this app never says): a server's, whose newest
 * changes are in a second file while it runs. Its backup command puts them into the copy, which says WAL all the same.
 */
const isServers = (bytes: Uint8Array) => bytes[18] === 2

/** What is in the file, and what is in live now (nothing said when that can't be read). */
export const lookAt = (sqlite3: Sqlite, live: Database, file: Blob, { room = unknownRoom }: { room?: Room } = {}): Promise<Preview | Refusal> =>
  orRefusal(async () => {
    const bytes = await bytesOf(file)
    const backup = await openBackup(sqlite3, bytes)
    try {
      await mustFit(live, backup.db, room)
    } finally {
      await backup.close()
    }
    const found = { file: backup.contents, ...(isServers(bytes) && { fromServer: true }) }
    try {
      return { ...found, here: contentsOf(live) }
    } catch {
      return found
    }
  })

/**
 * Puts the file's data in place of live's. Until replace nothing of live is touched. replace is one transaction: it
 * writes the pages it replaces to a journal first, and SQLite puts them back when a write fails, or at the next opening
 * when the browser was closed in the middle. id: the restore's, and the new id of the file's person. When its tab closed
 * before it answered, the next one runs it again (tabs.ts): found done by its id, it leaves alone what was entered since.
 */
export const restoreInto = (
  sqlite3: Sqlite,
  live: Database,
  { file, id }: Restore,
  { damaged, room = unknownRoom }: RestoreOptions = {},
): Promise<Refusal | undefined> =>
  orRefusal(async () => {
    if (isOf(live, id)) return undefined
    const backup = await openBackup(sqlite3, await bytesOf(file), id)
    try {
      const country = damaged ? undefined : foodCountryOf(live)
      if (country && !foodCountryOf(backup.db)) setSetting(backup.db, foodCountryKey, country.code) // (its foods may be here)
      await mustFit(live, backup.db, room)
      replace(sqlite3, live, backup.db, { damaged })
    } finally {
      await backup.close()
    }
    return undefined
  })

type Between = <T>(work: () => Promise<T>) => Promise<T>
type CallOptions = RestoreOptions & { onReplaced?: () => void }

/** The calls about backups (calls.ts) on live. between: runs work while no request is under way. onReplaced: after a restore. */
export function backupCalls(sqlite3: Sqlite, live: Database, between: Between, { onReplaced, ...options }: CallOptions = {}) {
  return {
    backupState: () => between(async () => backupState(live)),
    backup: () =>
      between(async () => {
        const { bytes, ...made } = makeBackup(sqlite3, live)
        return { ...made, file: new Blob([bytes as Uint8Array<ArrayBuffer>]) }
      }),
    backupKept: (kept: { madeAt: string; person: string }) =>
      between(async () => {
        keepMadeAt(live, kept)
        return null
      }),
    lookAtBackup: (file: Blob) => between(() => lookAt(sqlite3, live, file, options)),
    restoreBackup: (restore: Restore) =>
      between(async () => {
        const refused = await restoreInto(sqlite3, live, restore, options)
        if (!refused) onReplaced?.()
        return refused ?? null
      }),
  }
}
