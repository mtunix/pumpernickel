// The rows of a SQLite file, table by table, and SQLite's own checks of it (row-counts.ts): what a deploy compares
// before and after (docs/reference/database.md, "Database").
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { checkFile, countRows, DatabaseFileRefused } from './row-counts.ts'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pumpernickel-row-counts-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex')

test("countRows: every table's rows by name, SQLite's own tables left out, with what is still only in the write-ahead log", () => {
  const path = join(dir, 'training.db')
  const server = new DatabaseSync(path) // the server, running: its last commits are in training.db-wal
  onTestFinished(() => server.close())
  server.exec('PRAGMA journal_mode = WAL')
  server.exec(`CREATE TABLE weights (date TEXT PRIMARY KEY); CREATE TABLE "odd ""name""" (x); CREATE TABLE empty (x)`)
  server.exec(`INSERT INTO weights VALUES ('2026-12-01'), ('2026-12-02'); INSERT INTO "odd ""name""" VALUES (1)`)
  server.exec('ANALYZE') // makes sqlite_stat1, SQLite's

  const counts = countRows(path)
  expect(counts).toEqual({ empty: 0, 'odd "name"': 1, weights: 2 })
  expect(Object.keys(counts)).toEqual(['empty', 'odd "name"', 'weights'])
})

test('countRows writes nothing: the file stays as it was, and no -wal or -shm is left next to it', () => {
  const path = join(dir, 'training.db.bak')
  const db = new DatabaseSync(path)
  db.exec("PRAGMA journal_mode = WAL; CREATE TABLE weights (date TEXT); INSERT INTO weights VALUES ('2026-12-01')")
  db.close()
  const before = hash(path)

  expect(countRows(path)).toEqual({ weights: 1 })
  expect(hash(path)).toBe(before)
  expect(readdirSync(dir)).toEqual(['training.db.bak'])
})

test('a write-ahead log that nobody has open (a server that stopped without closing): read with it, never written into the file', () => {
  const live = join(dir, 'live')
  const crashed = join(dir, 'crashed')
  mkdirSync(live)
  mkdirSync(crashed)
  const server = new DatabaseSync(join(live, 'training.db'))
  server.exec("PRAGMA journal_mode = WAL; CREATE TABLE weights (date TEXT); INSERT INTO weights VALUES ('2026-12-01'), ('2026-12-02')")
  // Its files as a crash leaves them: the commits only in training.db-wal.
  for (const name of ['training.db', 'training.db-wal', 'training.db-shm']) copyFileSync(join(live, name), join(crashed, name))
  server.close()
  const path = join(crashed, 'training.db')
  const before = hash(path)

  expect(countRows(path)).toEqual({ weights: 2 })
  expect(checkFile(path)).toEqual({ integrity: ['ok'], foreignKeys: [] })
  expect(hash(path)).toBe(before)
  expect(readdirSync(crashed).sort()).toEqual(['training.db', 'training.db-shm', 'training.db-wal'])
})

test('countRows and checkFile refuse a file that is not there (and make none) or is no SQLite database', () => {
  const missing = join(dir, 'nothing-here.db')
  expect(() => countRows(missing)).toThrow(new DatabaseFileRefused(`There is no database at ${missing}.`))
  expect(() => checkFile(missing)).toThrow(new DatabaseFileRefused(`There is no database at ${missing}.`))
  expect(readdirSync(dir)).toEqual([])

  const text = join(dir, 'notes.txt')
  writeFileSync(text, 'Squats 3 × 5 at 100 kg, and then some more lines so that the file is longer than a header. '.repeat(20))
  expect(() => countRows(text)).toThrow(new DatabaseFileRefused(`${text} is not a SQLite database.`))
  expect(() => checkFile(text)).toThrow(new DatabaseFileRefused(`${text} is not a SQLite database.`))
})

test("checkFile: SQLite's integrity_check and foreign_key_check, a row whose parent is missing found", () => {
  const path = join(dir, 'training.db')
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: false })
  db.exec('CREATE TABLE plans (id INTEGER PRIMARY KEY); CREATE TABLE plan_entries (id INTEGER PRIMARY KEY, plan_id INTEGER REFERENCES plans (id))')
  db.exec('INSERT INTO plans VALUES (1); INSERT INTO plan_entries VALUES (1, 1)')
  expect(checkFile(path)).toEqual({ integrity: ['ok'], foreignKeys: [] })

  db.exec('INSERT INTO plan_entries VALUES (2, 7)')
  db.close()
  expect(checkFile(path)).toEqual({ integrity: ['ok'], foreignKeys: [{ table: 'plan_entries', rowid: 2, parent: 'plans' }] })
})
