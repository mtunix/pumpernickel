// The migrations' dry run (dry-run.ts; node server/cli.ts migrate-dry-run <file>): run on a copy, never on the file.
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Migrator } from '@mikro-orm/migrations'
import { BackupRefused } from './backup.ts'
import { describeDryRun, migrateDryRun, type DryRun } from './dry-run.ts'
import { openSqlite, sqliteConnection, sqliteOrm } from './orm.ts'
import { longTest } from '../testing/test-databases.ts'

vi.setConfig({ testTimeout: longTest(30_000) })

let dir: string
let temp: string // where the dry run makes its copy
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pumpernickel-dry-run-'))
  temp = join(dir, 'tmp')
  mkdirSync(temp)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex')

/** A training.db as 0.3.1 left it: migrated up to the band sets (21 migrations), the holidays' not yet; one plan. */
async function fileOf031(path: string) {
  const orm = sqliteOrm(path)
  try {
    await (orm.migrator as Migrator).up({ to: 'Migration20261221063429_band_sets' })
    const db = await sqliteConnection(orm)
    const { id } = db.prepare('SELECT id FROM users').get() as { id: string }
    db.prepare("INSERT INTO plans (id, starts_on, note, user_id) VALUES (1, '2026-01-05', 'Usual', ?)").run(id)
  } finally {
    await orm.close()
  }
}

test('applies the migrations a file lacks to a copy of it, and says which and what changed; the file and the temporary folder stay as they were', async () => {
  const path = join(dir, 'training.db.bak')
  await fileOf031(path)
  const before = hash(path)

  const run = await migrateDryRun(path, { tempRoot: temp })
  // The holidays' migration rebuilds the plans table (holidays.ts): with its rows.
  expect(run.applied[0]).toBe('applied migration Migration20261223090315_holidays')
  expect(run.changed).toContainEqual({ table: 'kept_apart', before: null, after: 0 })
  expect(run.changed).toContainEqual({ table: 'mikro_orm_migrations', before: 21, after: 21 + run.applied.length })
  expect(run.changed.map((change) => change.table)).not.toContain('plans')
  expect(run).toMatchObject({ lost: [], integrity: ['ok'], foreignKeys: [], integrityBefore: ['ok'], foreignKeysBefore: [] })

  expect(hash(path)).toBe(before)
  expect(readdirSync(dir).sort()).toEqual(['tmp', 'training.db.bak'])
  expect(readdirSync(temp)).toEqual([])
})

test('a file that is up to date: no migrations, no table changed', async () => {
  const path = join(dir, 'training.db')
  await (await openSqlite(path)).close()

  expect(await migrateDryRun(path, { tempRoot: temp })).toEqual({
    applied: [],
    changed: [],
    lost: [],
    integrity: ['ok'],
    foreignKeys: [],
    integrityBefore: ['ok'],
    foreignKeysBefore: [],
  })
})

test('a migration that loses rows (a fake one, after the real ones): the tables that lost them', async () => {
  const path = join(dir, 'training.db.bak')
  await fileOf031(path)
  const lossy = async (copy: string, log: (message: string) => void) => {
    const orm = await openSqlite(copy, log)
    ;(await sqliteConnection(orm)).exec('DELETE FROM plans')
    log(`${copy}: applied migration Migration20261224000000_lossy`)
    return orm
  }

  const run = await migrateDryRun(path, { open: lossy, tempRoot: temp })
  expect(run.applied.at(-1)).toBe('applied migration Migration20261224000000_lossy')
  expect(run.lost).toEqual([{ table: 'plans', before: 1, after: 0 }])
  expect(run.changed).toContainEqual({ table: 'plans', before: 1, after: 0 })
  expect(readdirSync(temp)).toEqual([])
})

test('a row whose parent was missing before the migrations already: found before them and after', async () => {
  const path = join(dir, 'training.db')
  await (await openSqlite(path)).close()
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: false })
  db.exec("INSERT INTO plans (starts_on, user_id) VALUES ('2026-01-05', 'nobody')")
  db.close()

  const run = await migrateDryRun(path, { tempRoot: temp })
  expect(run.foreignKeysBefore).toEqual([{ table: 'plans', rowid: 1, parent: 'users' }])
  expect(run.foreignKeys).toEqual([{ table: 'plans', rowid: 1, parent: 'users' }])
  expect(run.lost).toEqual([])
})

test('a row whose parent a migration removed (a fake one): found after the migrations only', async () => {
  const path = join(dir, 'training.db.bak')
  await fileOf031(path)
  const orphaning = async (copy: string, log: (message: string) => void) => {
    const orm = await openSqlite(copy, log)
    const db = await sqliteConnection(orm)
    db.exec('PRAGMA foreign_keys = OFF')
    db.exec("INSERT INTO plans (starts_on, user_id) VALUES ('2026-02-02', 'nobody')")
    return orm
  }

  const run = await migrateDryRun(path, { open: orphaning, tempRoot: temp })
  expect(run.foreignKeysBefore).toEqual([])
  expect(run.foreignKeys).toEqual([{ table: 'plans', rowid: 2, parent: 'users' }])
})

test('migrations that fail: the error, and the copy is removed', async () => {
  const path = join(dir, 'training.db.bak')
  await fileOf031(path)
  const before = hash(path)
  const failing = async () => {
    throw new Error('no such column: kind')
  }

  await expect(migrateDryRun(path, { open: failing, tempRoot: temp })).rejects.toThrow('no such column: kind')
  expect(readdirSync(temp)).toEqual([])
  expect(hash(path)).toBe(before)
})

test('a file that is not there: refused, and nothing is made', async () => {
  const missing = join(dir, 'nothing-here.db')
  await expect(migrateDryRun(missing, { tempRoot: temp })).rejects.toThrow(new BackupRefused(`There is no database at ${missing}.`))
  expect(readdirSync(dir)).toEqual(['tmp'])
  expect(readdirSync(temp)).toEqual([])
})

const passed: DryRun = {
  applied: ['applied migration Migration20261223090315_holidays'],
  changed: [
    { table: 'kept_apart', before: null, after: 0 },
    { table: 'mikro_orm_migrations', before: 21, after: 22 },
  ],
  lost: [],
  integrity: ['ok'],
  foreignKeys: [],
  integrityBefore: ['ok'],
  foreignKeysBefore: [],
}

test('describeDryRun: what was applied, what changed, the checks; exit code 0 when no table lost rows and both checks pass', () => {
  expect(describeDryRun('/data/training.db.bak', passed)).toEqual({
    out: [
      'A dry run of the migrations on a copy of /data/training.db.bak (the file itself is left as it is):',
      '- applied migration Migration20261223090315_holidays',
      'Rows, before → after:',
      '- kept_apart: a new table, 0 rows',
      '- mikro_orm_migrations: 21 → 22',
      'integrity_check: ok',
      'foreign_key_check: ok',
      'No table lost rows, and both checks pass.',
    ].join('\n'),
    code: 0,
  })
  expect(describeDryRun('/data/training.db', { ...passed, applied: [], changed: [] })).toEqual({
    out: [
      'A dry run of the migrations on a copy of /data/training.db (the file itself is left as it is):',
      '- no migration to apply: the file is up to date',
      'Rows, before → after: no table changed',
      'integrity_check: ok',
      'foreign_key_check: ok',
      'No table lost rows, and both checks pass.',
    ].join('\n'),
    code: 0,
  })
})

test('describeDryRun: exit code 1 when a table lost rows or a check fails, with each problem', () => {
  const failed: DryRun = {
    ...passed,
    changed: [
      { table: 'plans', before: 2, after: 0 },
      { table: 'weights', before: 5, after: 6 },
    ],
    lost: [{ table: 'plans', before: 2, after: 0 }],
    integrity: ['row 3 missing from index plans_starts_on_unique', 'wrong # of entries in index plans_starts_on_unique'],
    foreignKeys: [
      { table: 'plan_entries', rowid: 4, parent: 'plans' },
      { table: 'plan_entries', rowid: 5, parent: 'plans' },
    ],
  }
  expect(describeDryRun('/data/training.db.bak', failed)).toEqual({
    out: [
      'A dry run of the migrations on a copy of /data/training.db.bak (the file itself is left as it is):',
      '- applied migration Migration20261223090315_holidays',
      'Rows, before → after:',
      '- plans: 2 → 0 (fewer)',
      '- weights: 5 → 6',
      'integrity_check: 2 problems',
      '- row 3 missing from index plans_starts_on_unique',
      '- wrong # of entries in index plans_starts_on_unique',
      'foreign_key_check: 2 rows whose parent row is not there',
      '- plan_entries, rowid 4: no row in plans',
      '- plan_entries, rowid 5: no row in plans',
      'Failed: rows were lost (plans), integrity_check found new problems, foreign_key_check found new rows without their parent.',
    ].join('\n'),
    code: 1,
  })
})

test('describeDryRun: one problem of each check', () => {
  const { out } = describeDryRun('/data/training.db.bak', {
    ...passed,
    integrity: ['Page 5: never used'],
    foreignKeys: [{ table: 'plan_entries', rowid: 4, parent: 'plans' }],
  })
  expect(out.split('\n')).toEqual(expect.arrayContaining(['integrity_check: 1 problem', 'foreign_key_check: 1 row whose parent row is not there']))
})

test('describeDryRun lists at most 20 problems of each check', () => {
  const foreignKeys = Array.from({ length: 23 }, (_, i) => ({ table: 'plan_entries', rowid: i + 1, parent: 'plans' }))
  const { out } = describeDryRun('/data/training.db.bak', { ...passed, foreignKeys })
  const lines = out.split('\n')
  expect(lines.filter((line) => line.startsWith('- plan_entries'))).toHaveLength(20)
  expect(lines).toContain('- … and 3 more')
  expect(lines).toContain('foreign_key_check: 23 rows whose parent row is not there')
})

test('describeDryRun: problems the file had before the migrations already are said as such, and fail nothing (exit code 0)', () => {
  const orphans = [
    { table: 'plan_entries', rowid: 4, parent: 'plans' },
    { table: 'plan_entries', rowid: 5, parent: 'plans' },
  ]
  // The same after the migrations as before (a rebuilt table may give its rows new rowids: counted by table and parent).
  const same = { ...passed, foreignKeysBefore: orphans, foreignKeys: [orphans[0], { ...orphans[1], rowid: 9 }] }
  expect(describeDryRun('/data/training.db.bak', same).code).toBe(0)
  expect(describeDryRun('/data/training.db.bak', same).out.split('\n').slice(-4)).toEqual([
    'foreign_key_check: 2 rows whose parent row is not there, all of them there before the migrations already',
    '- plan_entries, rowid 4: no row in plans',
    '- plan_entries, rowid 9: no row in plans',
    'No table lost rows, and the migrations made no new problem (the file had some before them: above).',
  ])

  const integrity = ['Page 5: never used']
  const fixed = { ...passed, integrityBefore: integrity }
  expect(describeDryRun('/data/training.db.bak', fixed)).toMatchObject({ code: 0 })
  expect(describeDryRun('/data/training.db.bak', fixed).out.split('\n').slice(-3)).toEqual([
    'integrity_check: ok (before the migrations: 1 problem)',
    'foreign_key_check: ok',
    'No table lost rows, and the migrations made no new problem (the file had some before them: above).',
  ])
  const kept = { ...passed, integrityBefore: integrity, integrity }
  expect(describeDryRun('/data/training.db.bak', kept).code).toBe(0)
  expect(describeDryRun('/data/training.db.bak', kept).out.split('\n')).toContain('integrity_check: 1 problem, all of them there before the migrations already')
})

test('describeDryRun: a problem more than before the migrations fails (exit code 1)', () => {
  const orphan = { table: 'plan_entries', rowid: 4, parent: 'plans' }
  const more = { ...passed, foreignKeysBefore: [orphan], foreignKeys: [orphan, { ...orphan, rowid: 5 }] }
  const { out, code } = describeDryRun('/data/training.db.bak', more)
  expect(code).toBe(1)
  expect(out.split('\n')).toContain('foreign_key_check: 2 rows whose parent row is not there, 1 of them there before the migrations already')
  expect(out.split('\n').at(-1)).toBe('Failed: foreign_key_check found new rows without their parent.')

  const integrity = { ...passed, integrityBefore: ['Page 5: never used'], integrity: ['Page 5: never used', 'Page 6: never used'] }
  const failed = describeDryRun('/data/training.db.bak', integrity)
  expect(failed.code).toBe(1)
  expect(failed.out.split('\n')).toContain('integrity_check: 2 problems, 1 of them there before the migrations already')
  expect(failed.out.split('\n').at(-1)).toBe('Failed: integrity_check found new problems.')
})
