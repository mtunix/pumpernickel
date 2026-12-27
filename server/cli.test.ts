// node server/cli.ts backup <file> (cli.ts, backup.ts): a copy of training.db while the server may be running;
// migrate-dry-run <file> (dry-run.ts): a version's migrations on a copy of one; row-counts [file] (row-counts.ts).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { runCli } from './cli.ts'
import { openDatabase } from './db.ts'
import { openSqlite } from './platform/orm.ts'
import { firstUserEm, longTest } from './testing/test-databases.ts'
import { Weight } from './body/entities.ts'

vi.setConfig({ testTimeout: longTest(30_000) })

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pumpernickel-backup-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

test('backup <file> copies training.db while the server has it open, with what is still only in its write-ahead log', async () => {
  const path = join(dir, 'training.db')
  const orm = await openDatabase(path) // the server, running
  onTestFinished(() => orm.close())
  await (await firstUserEm(orm)).upsert(Weight, { date: '2026-12-18', kg: 81.5 })
  expect(existsSync(`${path}-wal`)).toBe(true)
  const target = join(dir, 'backup-2026-12-18.db')

  expect(await runCli(['backup', target], { DB_PATH: path })).toEqual({ out: `Backed up ${path} to ${target}.`, code: 0 })
  const copy = new DatabaseSync(target, { readOnly: true })
  onTestFinished(() => copy.close())
  expect(copy.prepare('SELECT date, kg FROM weights').all()).toEqual([{ date: '2026-12-18', kg: 81.5 }])
  expect(copy.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
  // DATABASE_URL sqlite:/// names the file as well.
  const again = join(dir, 'again.db')
  expect((await runCli(['backup', again], { DATABASE_URL: `sqlite://${path}` })).code).toBe(0)
})

test('backup refuses a file that is there (and leaves it as it was), and a database that is not', async () => {
  const path = join(dir, 'training.db')
  await (await openDatabase(path)).close()
  const target = join(dir, 'backup.db')
  writeFileSync(target, 'last week')

  expect(await runCli(['backup', target], { DB_PATH: path })).toEqual({
    out: `${target} is there already: a backup never overwrites a file. Choose a new name.`,
    code: 1,
  })
  expect(readFileSync(target, 'utf8')).toBe('last week')

  const missing = join(dir, 'nothing-here.db')
  const fresh = join(dir, 'fresh.db')
  expect(await runCli(['backup', fresh], { DB_PATH: missing })).toEqual({ out: `There is no database at ${missing}.`, code: 1 })
  expect([existsSync(missing), existsSync(fresh)]).toEqual([false, false])
})

test('a backup whose database cannot be opened leaves no file behind', async () => {
  const unreadable = join(dir, 'training.db')
  mkdirSync(unreadable) // (a folder: as impossible to open as a file of another user)
  const target = join(dir, 'backup.db')
  await expect(runCli(['backup', target], { DB_PATH: unreadable })).rejects.toThrow('unable to open database file')
  expect(existsSync(target)).toBe(false)
})

test('a command about a person makes no database where there is none', async () => {
  const missing = join(dir, 'nothing-here.db')
  for (const args of [
    ['login-link', 'ann'],
    ['api-token', 'ann', 'read', 'Laptop'],
    ['api-tokens', 'ann'],
    ['revoke-token', 'ann', 'an-id'],
  ])
    expect(await runCli(args, { DB_PATH: missing }), args[0]).toEqual({ out: `There is no database at ${missing}.`, code: 1 })
  expect(readdirSync(dir)).toEqual([])
})

test('backup with PostgreSQL: pg_dump is the way', async () => {
  expect(await runCli(['backup', join(dir, 'backup.db')], { DATABASE_URL: 'postgres://app:secret@db:5432/pumpernickel' })).toEqual({
    out: 'DATABASE_URL is PostgreSQL: back it up with pg_dump (README.md, "Data and backups").',
    code: 1,
  })
  expect(existsSync(join(dir, 'backup.db'))).toBe(false)
})

test('backup, migrate-dry-run without a file, or any with more: the usage', async () => {
  const usage = {
    out:
      'Usage: node server/cli.ts login-link <username>\n' +
      '       node server/cli.ts api-token <username> <read|write> <name> [--expires <time>]\n' +
      '       node server/cli.ts api-tokens <username>\n' +
      '       node server/cli.ts revoke-token <username> <id>\n' +
      '       node server/cli.ts backup <file>\n' +
      '       node server/cli.ts migrate-dry-run <file>\n' +
      '       node server/cli.ts row-counts [file]',
    code: 2,
  }
  expect(await runCli(['backup'], {})).toEqual(usage)
  expect(await runCli(['backup', 'a.db', 'b.db'], {})).toEqual(usage)
  expect(await runCli(['migrate-dry-run'], {})).toEqual(usage)
  expect(await runCli(['migrate-dry-run', 'a.db', 'b.db'], {})).toEqual(usage)
  expect(await runCli(['migrate-dry-run', ''], {})).toEqual(usage)
  expect(await runCli(['row-counts', 'a.db', 'b.db'], {})).toEqual(usage)
  expect(await runCli(['row-counts', ''], {})).toEqual(usage)
})

test('migrate-dry-run <file>: the report on a copy, what the server does at its start included; the file stays as it was', async () => {
  // Migrated, but never started: the start then makes the first plan of each person (db.ts, startDatabase).
  const path = join(dir, 'training.db.bak')
  await (await openSqlite(path)).close()
  const before = readFileSync(path)

  const { out, code } = await runCli(['migrate-dry-run', path], {})
  expect(code).toBe(0)
  const lines = out.split('\n')
  expect(lines.slice(0, 3)).toEqual([
    `A dry run of the migrations on a copy of ${path} (the file itself is left as it is):`,
    '- no migration to apply: the file is up to date',
    'Rows, before → after:',
  ])
  expect(lines).toContain('- plans: 0 → 1')
  expect(lines.slice(-3)).toEqual(['integrity_check: ok', 'foreign_key_check: ok', 'No table lost rows, and both checks pass.'])
  expect(readFileSync(path).equals(before)).toBe(true)
  expect(readdirSync(dir)).toEqual(['training.db.bak'])
})

test('migrate-dry-run refuses a file that is not there, and says why the migrations failed on a copy', async () => {
  const missing = join(dir, 'nothing-here.db')
  expect(await runCli(['migrate-dry-run', missing], {})).toEqual({ out: `There is no database at ${missing}.`, code: 1 })

  // Another app's file: the server's start refuses it (legacy-schema.ts), and so does the dry run, on its copy.
  const other = join(dir, 'other.db')
  const db = new DatabaseSync(other)
  db.exec('CREATE TABLE recipes (id INTEGER PRIMARY KEY, name TEXT)')
  db.close()
  const { out, code } = await runCli(['migrate-dry-run', other], {})
  expect(code).toBe(1)
  expect(out).toMatch(new RegExp(`^The dry run failed on the copy of ${other.replaceAll('.', '\\.')}: .`))
  expect(readdirSync(dir).sort()).toEqual(['other.db'])
})

test("row-counts [file]: each table's rows as JSON, of the file or of the server's database", async () => {
  const path = join(dir, 'training.db')
  const orm = await openDatabase(path) // the server, running
  onTestFinished(() => orm.close())
  await (await firstUserEm(orm)).upsert(Weight, { date: '2026-12-18', kg: 81.5 })

  const named = await runCli(['row-counts', path], {})
  expect(named.code).toBe(0)
  const counts = JSON.parse(named.out)
  expect(counts).toMatchObject({ weights: 1, users: 1, plans: 1 })
  expect(Object.keys(counts)).toEqual(Object.keys(counts).sort())
  expect(Object.values(counts).every((count) => Number.isInteger(count))).toBe(true)
  expect(await runCli(['row-counts'], { DB_PATH: path })).toEqual(named)
  expect(await runCli(['row-counts'], { DATABASE_URL: `sqlite://${path}` })).toEqual(named)
})

test('row-counts refuses a file that is not there, and PostgreSQL', async () => {
  const missing = join(dir, 'nothing-here.db')
  expect(await runCli(['row-counts', missing], {})).toEqual({ out: `There is no database at ${missing}.`, code: 1 })
  expect(await runCli(['row-counts'], { DB_PATH: missing })).toEqual({ out: `There is no database at ${missing}.`, code: 1 })
  expect(existsSync(missing)).toBe(false)
  expect(await runCli(['row-counts'], { DATABASE_URL: 'postgres://app:secret@db:5432/pumpernickel' })).toEqual({
    out: 'DATABASE_URL is PostgreSQL: row-counts counts the rows of a SQLite file.',
    code: 1,
  })
})
