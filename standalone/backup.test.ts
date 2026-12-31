// The backup file and the way back (backup.ts), on SQLite's own way to the browser's files over files in memory
// (testing/fake-opfs.ts): so a browser that is closed, has no room left or loses its power is tried at every single
// write of a restore. That the page and a real browser do it too: e2e/backup.spec.ts.
import type { Database } from '@sqlite.org/sqlite-wasm'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Worker } from 'node:worker_threads'
import type { Migrator } from '@mikro-orm/migrations'
import { openDatabase } from '../server/db.ts'
import { sqliteOrm } from '../server/platform/orm.ts'
import { legacyDatabase } from '../server/testing/test-databases.ts'
import { FakeOpfs, loadBrowserSqlite } from './testing/fake-opfs.ts'
import { type Answers, ask, startOn } from './testing/on-disk.ts'
import { openStandalone } from './testing/open.ts'

type Sqlite = Awaited<ReturnType<typeof loadBrowserSqlite>>
type Backup = typeof import('./backup.ts')
let backup: Backup
let wasm: typeof import('./wasm-sqlite.ts')
let sqlite3: Sqlite

beforeAll(async () => {
  await import('./node-globals.ts')
  backup = await import('./backup.ts')
  wasm = await import('./wasm-sqlite.ts')
  sqlite3 = await loadBrowserSqlite()
})
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))

/** Logs a set, a weigh-in and a food on each of the days. */
async function log(app: Answers, name: string, dates: string[]) {
  const { id: group } = await ask(app, 'POST', '/api/groups', { name })
  const { id: exercise } = await ask(app, 'POST', '/api/exercises', { name, groupIds: [group] })
  for (const date of dates) {
    await ask(app, 'PUT', `/api/days/${date}/exercises/${exercise}`, { setsDone: 2 })
    await ask(app, 'PUT', `/api/weights/${date}`, { kg: 80 })
    await ask(app, 'POST', `/api/days/${date}/diary`, { meal: 'lunch', quick: { name, nutrients: { kcal: 380 } } })
  }
}

/** An app with something logged, its connection (to change it by hand) and its backup file. */
async function filled(name = 'Rows', dates = ['2026-12-01', '2026-12-03']) {
  const opened = await openStandalone()
  await log(opened.app, name, dates)
  const file = (change = (_db: Database) => {}) => {
    change(opened.db)
    return new Blob([backup.makeBackup(opened.sqlite3, opened.db, '2026-12-20T10:00:00.000Z').bytes as Uint8Array<ArrayBuffer>])
  }
  return { ...opened, file, raw: () => new Blob([opened.sqlite3.capi.sqlite3_js_db_export(opened.db) as Uint8Array<ArrayBuffer>]) }
}

/** A restore of file, as the page asks for it. */
const aRestore = (file: Blob) => ({ file, id: crypto.randomUUID() })

const exportOf = (app: Answers) => ask(app, 'GET', '/api/export.json')

test("the file is a server's training.db as it is, with everything of the person's", async () => {
  const { app, file } = await filled()
  const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-backup-'))
  onTestFinished(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'training.db')
  writeFileSync(path, new Uint8Array(await file().arrayBuffer()))
  const thread = new Worker(new URL('./testing/the-server.ts', import.meta.url), { workerData: { file: path } })
  onTestFinished(async () => void (await thread.terminate()))
  const { port } = await new Promise<{ port: number }>((resolve, reject) => thread.once('message', resolve).once('error', reject))
  const served = await (await fetch(`http://127.0.0.1:${port}/api/export.json`)).json()
  expect(served.set_logs).toHaveLength(2)
  const here = await exportOf(app)
  expect({ ...served, exportedAt: null }).toEqual({ ...here, exportedAt: null })
})

test('the answers kept for changes sent twice are not in the file, nor left readable in it', async () => {
  const { app, db, file } = await filled()
  const headers = { 'content-type': 'application/json', 'idempotency-key': 'once' }
  await app.answer({ method: 'POST', url: '/api/groups', headers, body: '{"name":"Only in the kept answer"}' })
  db.exec("DELETE FROM muscle_groups WHERE name LIKE 'Only%'")
  expect(await file().text()).not.toContain('Only in the kept answer')
  expect(db.selectValue('SELECT count(*) FROM idempotency_keys')).toBe(1) // (still there for this browser)
})

test('a look says what is in the file and what is here, and changes nothing', async () => {
  const { file } = await filled('Rows', ['2026-12-01', '2026-12-03', '2026-12-05'])
  const disk = new FakeOpfs()
  const { app, calls, stop } = await startOn(disk)
  await log(app, 'Dips', ['2026-12-24'])
  const before = await exportOf(app)
  expect(await calls.lookAtBackup(file())).toEqual({
    file: { madeAt: '2026-12-20T10:00:00.000Z', from: '2026-12-01', to: '2026-12-05', days: 3, sets: 6, entries: 3, weighIns: 3 },
    here: { from: '2026-12-24', to: '2026-12-24', days: 1, sets: 2, entries: 1, weighIns: 1 },
  })
  expect(await exportOf(app)).toEqual(before)
  await stop()
})

test("a server's file, which may lack what the server had not written into it yet, is said to be one", async () => {
  const { raw, file } = await filled()
  const { calls, stop } = await startOn(new FakeOpfs())
  const bytes = new Uint8Array(await raw().arrayBuffer())
  bytes.fill(2, 18, 20) // (as SQLite marks a database that writes ahead)
  expect(await calls.lookAtBackup(new Blob([bytes]))).toMatchObject({ fromServer: true })
  expect(await calls.lookAtBackup(file())).not.toHaveProperty('fromServer')
  await stop()
})

test("a server's file is taken whatever its age: from before the migrations and adopted since, or left at any of them", { timeout: 60_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-backup-'))
  onTestFinished(() => rmSync(dir, { recursive: true }))
  const files: [string, string][] = []
  const path = (name: string) => {
    files.push([name, join(dir, `${files.length}.db`)])
    return files.at(-1)![1]
  }
  const old = path('from v0.1.0')
  legacyDatabase(old).close()
  await (await openDatabase(old)).close()
  // (As the first versions made it: legacy-schema.test.ts)
  const oldest = path('of an older shape')
  const db = new DatabaseSync(oldest)
  db.exec(`
    CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE set_logs (date TEXT NOT NULL, exercise_id INTEGER NOT NULL, sets_done INTEGER NOT NULL, PRIMARY KEY (date, exercise_id));
  `)
  db.close()
  await (await openDatabase(oldest)).close()
  const pending = async (orm = sqliteOrm(join(dir, 'none.db'))) => {
    const names = (await (orm.migrator as Migrator).getPending()).map(({ name }) => name)
    await orm.close()
    return names
  }
  for (const name of await pending()) {
    const orm = sqliteOrm(path(`left at ${name}`))
    await (orm.migrator as Migrator).up({ to: name })
    await orm.close()
  }
  expect(files.length).toBeGreaterThan(30)
  const { calls, stop } = await startOn(new FakeOpfs())
  for (const [name, file] of files) expect(await calls.lookAtBackup(new Blob([readFileSync(file)])), name).toHaveProperty('file')
  await stop()
})

test('a restore brings back everything, also at the next start', async () => {
  const from = await filled()
  const disk = new FakeOpfs()
  let running = await startOn(disk)
  await log(running.app, 'Dips', ['2026-12-24'])
  expect(await running.calls.restoreBackup(aRestore(from.file()))).toBeNull()
  const wanted = await exportOf(from.app)
  expect(await exportOf(running.app)).toEqual(wanted)
  await log(running.app, 'After', ['2026-12-25']) // (and goes on)
  await running.stop()
  running = await startOn(disk)
  const { set_logs } = await exportOf(running.app)
  expect(set_logs).toHaveLength(3)
  expect(running.pool.getFileNames()).toEqual(['/training.db'])
  await running.stop()
})

test('what a page still holds from before a restore is refused, also with a backup of this very browser', async () => {
  const { app, calls, stop } = await startOn(new FakeOpfs())
  await log(app, 'Rows', ['2026-12-01'])
  const { id: person } = await ask(app, 'GET', '/api/me')
  await ask(app, 'POST', '/api/groups', { name: 'Before' }, { person })
  await calls.restoreBackup(aRestore((await calls.backup()).file))
  await ask(app, 'POST', '/api/groups', { name: 'Late' }, { person, status: [401] })
  const { id: now, first } = await ask(app, 'GET', '/api/me')
  expect(now).not.toBe(person)
  expect(first).toBe(true)
  expect((await ask(app, 'GET', '/api/groups', undefined, { person: now })).map(({ name }: { name: string }) => name)).toEqual(['Rows', 'Before'])
  await stop()
})

test('a restore run again, its tab gone before the answer, leaves alone what was entered since', async () => {
  const from = await filled()
  const disk = new FakeOpfs()
  const onReplaced = vi.fn()
  let running = await startOn(disk, { onReplaced })
  const restore = aRestore(from.file())
  await running.calls.restoreBackup(restore)
  expect(onReplaced).toHaveBeenCalledOnce()
  await log(running.app, 'Since', ['2026-12-25'])
  await running.stop()
  running = await startOn(disk, { onReplaced })
  expect(await running.calls.restoreBackup(restore)).toBeNull()
  expect(onReplaced).toHaveBeenCalledTimes(2) // (the first tabs may not have heard it)
  expect((await exportOf(running.app)).set_logs).toHaveLength(3)
  await running.stop()
})

test('a change that waits for Open Food Facts while another tab restores is not in the restored data', async () => {
  let answer!: (response: Response) => void
  const sent = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)))
  const from = await filled()
  const { app, calls, stop } = await startOn(new FakeOpfs(), {}, { fetch: sent as typeof fetch })
  const { id: person } = await ask(app, 'GET', '/api/me')
  const headers = { 'content-type': 'application/json', 'x-pumpernickel-person': person, 'idempotency-key': 'under way' }
  const body = JSON.stringify({ meal: 'snacks', refId: 'off:4000000000010', amount: 100 })
  const logged = app.answer({ method: 'POST', url: '/api/days/2026-12-01/diary', headers, body })
  await vi.waitFor(() => expect(sent).toHaveBeenCalled())
  await calls.restoreBackup(aRestore(from.file()))
  const product = { code: '4000000000010', product_name: 'Skyr', countries_tags: ['en:germany'], nutriments: { 'energy-kcal_100g': 63 } }
  answer(Response.json({ status: 1, product }))
  expect((await logged).status).toBeGreaterThanOrEqual(400)
  expect({ ...(await exportOf(app)), exportedAt: null }).toEqual({ ...(await exportOf(from.app)), exportedAt: null })
  await stop()
})

test('a file of a server comes without its sign-in', async () => {
  const at = '2026-12-01T08:00:00.000Z'
  const { raw, db } = await filled()
  const id = db.selectValue('SELECT id FROM users') as string
  db.exec(`UPDATE users SET password_hash = 'scrypt-secret', switch_pin_hash = 'pin-secret'`)
  db.exec({
    sql: `INSERT INTO devices (id, token_hash, created_at, last_used_at, active_user_id) VALUES ('d', 'device-secret', '${at}', '${at}', ?)`,
    bind: [id],
  })
  db.exec({
    sql: `INSERT INTO api_tokens (id, user_id, name, token_hash, scope, created_at) VALUES ('t', ?, 'Claude', 'token-secret', 'read', '${at}')`,
    bind: [id],
  })
  db.exec(`INSERT INTO instance_settings (key, value) VALUES ('oidc_state_key', '"key-secret"'), ('passkey_flow_key', '"flow-secret"')`)
  const disk = new FakeOpfs()
  const { app, calls, stop } = await startOn(disk)
  expect(await calls.restoreBackup(aRestore(raw()))).toBeNull()
  expect((await exportOf(app)).set_logs).toHaveLength(2)
  const kept = [...disk.files()].map(({ now }) => new TextDecoder('latin1').decode(now)).join('')
  expect(kept).toContain('Rows')
  expect(kept).not.toContain('secret')
  await stop()
})

test('a file of an older version is brought up to date, also one from before there were accounts', async () => {
  const { MikroORM } = await import('@mikro-orm/core')
  const { commonOptions } = await import('../server/platform/orm-options.ts')
  const { TrainingSqliteDriver } = await import('../server/platform/sqlite-driver.ts')
  const migrationsList = Object.values(import.meta.glob<Record<string, never>>('../server/migrations/sqlite/Migration*.ts', { eager: true })).flatMap(
    (module) => Object.values(module),
  )
  const db = new sqlite3.oo1.DB(':memory:')
  const orm = await MikroORM.init({
    ...commonOptions(),
    driver: TrainingSqliteDriver,
    dbName: 'training.db',
    driverOptions: wasm.wasmDialect(sqlite3, db),
    migrations: { migrationsList, silent: true, snapshot: false },
  } as never)
  await orm.migrator.up({ to: 'Migration20261216185515_imported_weight_key' })
  db.exec("INSERT INTO exercises (id, name) VALUES (5, 'Rows'); INSERT INTO set_logs (date, exercise_id, sets_done) VALUES ('2026-11-02', 5, 3)")
  expect(db.selectValue("SELECT count(*) FROM sqlite_schema WHERE name = 'users'")).toBe(0)

  const running = await startOn(new FakeOpfs())
  expect(await running.calls.restoreBackup(aRestore(new Blob([sqlite3.capi.sqlite3_js_db_export(db) as Uint8Array<ArrayBuffer>])))).toBeNull()
  expect((await exportOf(running.app)).set_logs).toEqual([{ date: '2026-11-02', exercise_id: 5, sets_done: 3 }])
  await running.stop()
})

describe('a file that is refused changes nothing', () => {
  const text = (content: string) => async () => new Blob([content])
  const changed = (sql: string) => async () => {
    const { db, raw } = await filled()
    db.exec('PRAGMA foreign_keys = OFF')
    db.exec(sql)
    return raw()
  }
  test.each<[string, () => Promise<Blob>, object]>([
    ['no database', text('{"set_logs":[]}'), { refused: 'notABackup' }],
    ['an empty file', text(''), { refused: 'notABackup' }],
    ['another program’s database', changed('ALTER TABLE set_logs RENAME TO songs'), { refused: 'notABackup' }],
    ['cut off', async () => (await filled()).file().slice(0, 50_000), { refused: 'damaged' }],
    [
      'overwritten in the middle',
      async () => {
        const bytes = new Uint8Array(await (await filled()).file().arrayBuffer())
        return new Blob([bytes.fill(7, 20_000, 60_000)])
      },
      { refused: 'damaged' },
    ],
    ['a row whose parent is gone', changed('DELETE FROM exercises'), { refused: 'damaged' }],
    ['a table is gone', changed('DROP TABLE weights'), { refused: 'damaged' }],
    ['nobody in it', changed('DELETE FROM users'), { refused: 'damaged' }],
    [
      'something in it that would swallow what is entered later',
      changed('CREATE TRIGGER quiet BEFORE INSERT ON weights BEGIN SELECT raise(ignore); END'),
      { refused: 'damaged' },
    ],
    ['a view in it', changed('CREATE VIEW kilos AS SELECT kg FROM weights'), { refused: 'damaged' }],
    ['an index that keeps things apart is gone', changed('DROP INDEX exercises_name_unique'), { refused: 'damaged' }],
    ['a newer version', changed("INSERT INTO mikro_orm_migrations (name) VALUES ('Migration20991231000000_later')"), { refused: 'newer' }],
    ['from before the migrations', changed('DROP TABLE mikro_orm_migrations'), { refused: 'older' }],
    [
      'two people',
      changed("INSERT INTO users (id, username, display_name, role, created_at) VALUES ('2', 'bea', 'Bea', 'member', '2026-12-01')"),
      { refused: 'people', people: 2 },
    ],
  ])('%s', async (_name, file, refusal) => {
    const disk = new FakeOpfs()
    const { app, calls, stop } = await startOn(disk)
    await log(app, 'Dips', ['2026-12-24'])
    const chosen = await file()
    const [before, changes] = [await exportOf(app), disk.changes]
    expect(await calls.lookAtBackup(chosen)).toEqual(refusal)
    expect(await calls.restoreBackup(aRestore(chosen))).toEqual(refusal)
    expect(await exportOf(app)).toEqual(before)
    expect(disk.changes).toBe(changes) // (not one write)
    await stop()
  })
})

describe('at every write of a restore', { timeout: 60_000 }, () => {
  /** The files of a browser with its old data in them, and the file to restore. */
  async function old() {
    const from = await filled('New', ['2026-12-01', '2026-12-02', '2026-12-03'])
    const disk = new FakeOpfs()
    const { app, stop } = await startOn(disk)
    await log(app, 'Old', ['2026-12-24'])
    await stop()
    return { disk, file: from.file() }
  }

  /**
   * Of the some 500 writes of a restore, those tried: the first and the last, where files and the journal come and go,
   * and some of those between, which are one page after the other. EVERY_WRITE=1 tries all.
   */
  const isTried = (write: number, of: number) => !!process.env.EVERY_WRITE || write <= 30 || write > of - 40 || write % 10 === 0

  /** What the next start finds in the files, byte by byte, once SQLite has checked it (and put back a change cut short). */
  async function found(files: FakeOpfs) {
    files.use()
    const { pool, db } = await wasm.openInBrowser(sqlite3)
    expect(db.selectValue('PRAGMA integrity_check')).toBe('ok')
    const holds = Buffer.from(sqlite3.capi.sqlite3_js_db_export(db)).toString('base64')
    db.exec("INSERT INTO instance_settings (key, value) VALUES ('it goes', 'on')")
    db.close()
    await pool.removeVfs()
    return holds
  }

  test.each([
    ['the browser is closed', false, {}],
    ['the power goes', true, {}],
    ['the power goes, on the way out of an app that can’t start', true, { damaged: true }],
  ])('%s: the next start has all of the old data or all of the new', async (_name, powerCut, options) => {
    const { disk: files, file } = await old()
    const disk = files.copy()
    disk.keepsFlushed = powerCut
    const before = await found(disk.copy())
    const running = await startOn(disk, options)
    const left: FakeOpfs[] = []
    disk.onChange = () => void left.push(disk.copy({ powerCut }))
    await running.calls.restoreBackup(aRestore(file))
    disk.onChange = () => {}
    await running.stop()
    const after = await found(disk.copy({ powerCut }))
    expect(after).not.toBe(before)

    const holds = []
    const tried = left.filter((_, i) => isTried(i + 1, left.length))
    for (const files of tried) holds.push(await found(files))
    const switched = holds.indexOf(after)
    expect(switched).toBeGreaterThan(50) // (near the end: the journal's removal)
    expect(holds.map((held) => (held === before ? 'old' : held === after ? 'new' : 'neither'))).toEqual(holds.map((_, i) => (i < switched ? 'old' : 'new')))
  })

  test.each([
    ['fails once', false],
    ['and every one after it fail (no room left)', true],
  ])('it %s: the old data is there, now and at the next start', async (_name, forGood) => {
    const { disk, file } = await old()
    const before = await found(disk.copy())
    const next = await backup.openBackup(sqlite3, new Uint8Array(await file.arrayBuffer()))
    const whole = disk.copy().use()
    const counting = await wasm.openInBrowser(sqlite3)
    whole.changes = 0
    backup.replace(sqlite3, counting.db, next.db)
    const all = whole.changes
    counting.db.close()
    await counting.pool.removeVfs()

    let refused = 0
    for (let failing = 1; failing <= all; failing++) {
      if (!isTried(failing, all)) continue
      const files = disk.copy().use()
      const { pool, db } = await wasm.openInBrowser(sqlite3)
      db.selectValue('SELECT count(*) FROM users')
      files.changes = 0
      files.onChange = (count) => {
        if (count === failing || (forGood && count > failing)) throw Object.assign(new Error('No room left'), { name: 'QuotaExceededError' })
      }
      let failed = false
      try {
        backup.replace(sqlite3, db, next.db)
      } catch {
        failed = true
      }
      files.onChange = () => {}
      const left = files.copy()
      const now = Buffer.from(sqlite3.capi.sqlite3_js_db_export(db)).toString('base64')
      db.close()
      await pool.removeVfs()
      if (failed) {
        refused++
        expect(now === before, `write ${failing}, in the app still open`).toBe(true)
        expect((await found(left)) === before, `write ${failing}, at the next start`).toBe(true)
      } else {
        expect(now === before, `write ${failing} failed after the switch`).toBe(false)
        expect((await found(left)) === now, `write ${failing} failed after the switch, at the next start`).toBe(true)
      }
    }
    await next.close()
    expect(refused).toBeGreaterThan(50)
  })

  test('the person is told when it fails, and the app goes on with the old data', async () => {
    const { disk, file } = await old()
    const { app, calls, stop } = await startOn(disk)
    const before = await exportOf(app)
    disk.changes = 0
    disk.onChange = (count) => {
      if (count > 20) throw Object.assign(new Error('No room left'), { name: 'QuotaExceededError' })
    }
    await expect(calls.restoreBackup(aRestore(file))).rejects.toThrow(/SQLITE_IOERR/)
    disk.onChange = () => {}
    expect(await exportOf(app)).toEqual(before)
    await ask(app, 'POST', '/api/groups', { name: 'It goes on' })
    await stop()
  })
})

test.each<[string, (bytes: Uint8Array) => Uint8Array]>([
  ['its first page is gone', (bytes) => bytes.fill(7, 0, 100)],
  ['its middle is gone', (bytes) => bytes.fill(7, 5000, 60_000)],
  ['it was cut off', (bytes) => bytes.slice(0, 700)],
])('a database that no longer opens is replaced too: %s', async (_name, damage) => {
  const from = await filled()
  const disk = new FakeOpfs()
  const first = await startOn(disk)
  await log(first.app, 'Dips', ['2026-12-24'])
  await first.stop()
  const content = [...disk.files()].find(({ now }) => new TextDecoder().decode(now.subarray(0, 12)) === '/training.db')!
  const head = content.now.slice(0, 4096)
  const rest = damage(content.now.slice(4096))
  content.now = new Uint8Array([...head, ...rest])
  await expect(startOn(disk)).rejects.toThrow()

  const files = disk.copy().use()
  const { pool, db } = await wasm.openInBrowser(await loadBrowserSqlite().then((loaded) => (sqlite3 = loaded)))
  const calls = backup.backupCalls(sqlite3, db, (work) => work(), { damaged: true })
  expect(await calls.lookAtBackup(from.file())).not.toHaveProperty('refused')
  expect(await calls.restoreBackup(aRestore(from.file()))).toBeNull()
  db.close()
  pool.pauseVfs()
  const { app, stop } = await startOn(files)
  expect(await exportOf(app)).toEqual(await exportOf(from.app))
  await stop()
})

test('a file the browser has no room for is refused, and nothing changes', async () => {
  const from = await filled()
  const disk = new FakeOpfs()
  const { app, calls, stop } = await startOn(disk, { room: async () => 1_000_000 })
  await log(app, 'Dips', ['2026-12-24'])
  const changes = disk.changes
  const refusal = { refused: 'noRoom', bytes: expect.any(Number) }
  expect(await calls.lookAtBackup(from.file())).toEqual(refusal)
  expect(await calls.restoreBackup(aRestore(from.file()))).toEqual(refusal)
  expect(disk.changes).toBe(changes)
  await stop()
})

describe('the foods, which have files of their own', () => {
  /** An app in the United Kingdom with its foods, its products still being filled in until go. */
  async function filling() {
    const { samplePacks, testTools } = await import('./testing/food-packs.ts')
    const { FoodPacks } = await import('./foods/packs.ts')
    const { out, manifest, remove } = await samplePacks()
    onTestFinished(remove)
    let go!: () => void
    const wait = new Promise<void>((resolve) => (go = resolve))
    const { tools, site } = await testTools(out, manifest)
    const { app, db, sqlite3 } = await openStandalone({ foodPacks: new FoodPacks(tools), suggestedCountry: 'GB' })
    const packs = () => ask(app, 'GET', '/api/foods/packs')
    const idle = () => vi.waitFor(async () => expect((await packs()).running).toBeNull(), { timeout: 5000 })
    await app.housekeeping()
    await idle()
    site.answer = (file) => (file.startsWith('off') ? wait.then(() => undefined as never) : undefined)
    await ask(app, 'POST', '/api/foods/packs', {})
    return { app, packs, idle, go, calls: backup.backupCalls(sqlite3, db, app.between) }
  }

  test('a restore leaves them alone, and a fill under way; a file without a food country keeps the one here', async () => {
    const { app, calls, packs, idle, go } = await filling()
    expect(await calls.restoreBackup(aRestore((await filled()).file()))).toBeNull()
    await app.housekeeping()
    expect(await packs()).toMatchObject({ country: { code: 'GB' }, generic: { source: 'usda' }, running: { what: 'products' } })
    go()
    await idle()
    expect(await packs()).toMatchObject({ products: { foods: 1 }, failed: null })
  })

  test("a file of another food country: said before, then that country's foods come and its products are offered", async () => {
    const { app, calls, packs, idle, go } = await filling()
    const german = await filled()
    await ask(german.app, 'PUT', '/api/foods/country', { code: 'DE' })
    const file = german.file()
    expect(await calls.lookAtBackup(file)).toMatchObject({ file: { foodCountry: { code: 'DE' } }, here: { foodCountry: { code: 'GB' } } })
    await calls.restoreBackup(aRestore(file))
    await app.housekeeping()
    go()
    await idle()
    expect(await packs()).toMatchObject({ country: { code: 'DE' }, generic: { source: 'bls' }, products: null, offer: { foods: expect.any(Number) } })
  })
})

describe('another backup is due', () => {
  const days = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `2026-11-${String(from + i).padStart(2, '0')}`)
  const at = (date: string) => new Date(`${date}T12:00:00`)

  test('once seven days are logged, up to today', async () => {
    const { db } = await filled('Rows', [...days(6), '2026-12-31'])
    expect(backup.backupState(db, at('2026-11-20'))).toEqual({ madeAt: undefined, newDays: 6, due: false })
    db.exec("UPDATE weights SET date = '2026-11-07' WHERE date = '2026-12-31'")
    expect(backup.backupState(db, at('2026-11-20'))).toMatchObject({ newDays: 7, due: true })
  })

  test('then 30 days after the last one, with seven new days', async () => {
    const { db } = await filled('Rows', days(20))
    const person = db.selectValue('SELECT id FROM users') as string
    const madeAt = at('2026-11-10').toISOString()
    backup.keepMadeAt(db, { madeAt, person })
    expect(backup.backupState(db, at('2026-12-09'))).toEqual({ madeAt, newDays: 10, due: false })
    expect(backup.backupState(db, at('2026-12-10'))).toMatchObject({ due: true })
    backup.keepMadeAt(db, { madeAt: at('2026-11-14').toISOString(), person })
    expect(backup.backupState(db, at('2026-12-31'))).toMatchObject({ newDays: 6, due: false })
    backup.keepMadeAt(db, { madeAt: at('2026-11-20').toISOString(), person: 'someone before a restore' })
    expect(backup.backupState(db, at('2026-12-31'))).toMatchObject({ newDays: 6 })
  })

  test('a backup made while the clock was ahead counts as none once it is right again', async () => {
    const { db } = await filled('Rows', days(20))
    const person = db.selectValue('SELECT id FROM users') as string
    backup.keepMadeAt(db, { madeAt: at('2030-05-01').toISOString(), person }, at('2030-05-01'))
    expect(backup.backupState(db, at('2026-11-25'))).toEqual({ madeAt: undefined, newDays: 20, due: true })
    const madeAt = at('2026-11-20').toISOString()
    backup.keepMadeAt(db, { madeAt, person }, at('2026-11-25'))
    expect(backup.backupState(db, at('2026-11-25'))).toEqual({ madeAt, newDays: 0, due: false })
  })

  test('a restored file says itself when it was made', async () => {
    const from = await filled('Rows', days(9))
    const { calls, stop } = await startOn(new FakeOpfs())
    await calls.restoreBackup(aRestore(from.file()))
    expect(await calls.backupState()).toEqual({ madeAt: '2026-12-20T10:00:00.000Z', newDays: 0, due: false })
    await stop()
  })
})
