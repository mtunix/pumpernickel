// node server/cli.ts backup <file> (cli.ts, backup.ts): a copy of training.db while the server may be running.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { runCli } from './cli.ts'
import { openDatabase } from './db.ts'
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

test('backup with PostgreSQL: pg_dump is the way', async () => {
  expect(await runCli(['backup', join(dir, 'backup.db')], { DATABASE_URL: 'postgres://app:secret@db:5432/pumpernickel' })).toEqual({
    out: 'DATABASE_URL is PostgreSQL: back it up with pg_dump (README.md, "Data and backups").',
    code: 1,
  })
  expect(existsSync(join(dir, 'backup.db'))).toBe(false)
})

test('backup without a file, or with more: the usage', async () => {
  const usage = {
    out:
      'Usage: node server/cli.ts login-link <username>\n' +
      '       node server/cli.ts api-token <username> <read|write> <name> [--expires <time>]\n' +
      '       node server/cli.ts api-tokens <username>\n' +
      '       node server/cli.ts revoke-token <username> <id>\n' +
      '       node server/cli.ts backup <file>',
    code: 2,
  }
  expect(await runCli(['backup'], {})).toEqual(usage)
  expect(await runCli(['backup', 'a.db', 'b.db'], {})).toEqual(usage)
})
