// The migrations' dry run: node server/cli.ts migrate-dry-run <file> (docs/reference/database.md, "Database"). It runs
// a version's migrations on a copy of a SQLite file, never on the file itself, and says what they did: which ran, the
// tables whose number of rows changed, and SQLite's checks of the result. A deploy runs it with the new image on a
// backup of the server's database before it restarts the server on that image (scripts/deploy.ts).
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backupSqlite } from './backup.ts'
import { openSqlite, type Orm } from './orm.ts'
import { compareRowCounts, describeChange, type Change } from './row-changes.ts'
import { checkFile, countRows, type ForeignKeyProblem } from './row-counts.ts'

/**
 * What the dry run did: what the migrations said, the tables whose rows changed (lost: with fewer), and SQLite's checks
 * after the migrations and before them (what the file had already).
 */
export type DryRun = {
  applied: string[]
  changed: Change[]
  lost: Change[]
  integrity: string[]
  foreignKeys: ForeignKeyProblem[]
  integrityBefore: string[]
  foreignKeysBefore: ForeignKeyProblem[]
}

/** Opens a SQLite file and brings it up to date, as the server's start does; log hears what was done. */
type Open = (path: string, log: (message: string) => void) => Promise<Orm>

/**
 * Runs the migrations on a copy of the SQLite file at path, made in a folder of its own in tempRoot (the system's
 * temporary folder) with SQLite's backup API (backup.ts: also while a server has the file open, with what is still
 * only in its write-ahead log). open brings the copy up to date: the migrations alone (openSqlite) or, as the command
 * line does, all the server's start does to a database (openDatabase, db.ts). The copy's rows are counted, and SQLite
 * checks it, before and after: a problem the file had already is no problem of the migrations. The file itself is only read; the copy is removed, also when something fails
 * (the error is thrown on). Refuses a file that is not there (BackupRefused).
 */
export async function migrateDryRun(path: string, { open = openSqlite, tempRoot = tmpdir() }: { open?: Open; tempRoot?: string } = {}): Promise<DryRun> {
  const folder = mkdtempSync(join(tempRoot, 'pumpernickel-dry-run-'))
  try {
    const copy = join(folder, 'training.db')
    await backupSqlite(path, copy)
    const before = countRows(copy)
    const found = checkFile(copy)
    const applied: string[] = []
    // (openSqlite says each step with the file's path first: here that is the copy's, which means nothing to anyone.)
    const orm = await open(copy, (message) => applied.push(message.startsWith(`${copy}: `) ? message.slice(copy.length + 2) : message))
    await orm.close()
    const { changed, lost } = compareRowCounts(before, countRows(copy))
    return { applied, changed, lost, ...checkFile(copy), integrityBefore: found.integrity, foreignKeysBefore: found.foreignKeys }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

/** At most this many problems of each check are listed. */
const listed = 20

/** A list of lines, at most `listed` of them, with how many more there are. */
const listOf = (lines: string[]) => [
  ...lines.slice(0, listed).map((line) => `- ${line}`),
  ...(lines.length > listed ? [`- … and ${lines.length - listed} more`] : []),
]

const isOk = (integrity: string[]) => integrity.length === 1 && integrity[0] === 'ok'
const plural = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`

/** How many of after's problems the file had before the migrations already: as many as after has of each (multiset). */
function alreadyThere(after: string[], before: string[]) {
  const left = new Map<string, number>()
  for (const problem of before) left.set(problem, (left.get(problem) ?? 0) + 1)
  let found = 0
  for (const problem of after) {
    const count = left.get(problem) ?? 0
    if (count > 0) {
      found++
      left.set(problem, count - 1)
    }
  }
  return found
}

/** The suffix of a check's count: how many of the problems were there before the migrations already. */
const was = (old: number, count: number) =>
  old === 0 ? '' : old === count ? ', all of them there before the migrations already' : `, ${old} of them there before the migrations already`

/**
 * The dry run's report on the file at path, and its exit code: 0 when no table lost rows and the checks found no
 * problem the file didn't have before the migrations, else 1. A problem there before is said, and fails nothing: the
 * migrations didn't make it. Integrity problems are compared by their text; rows without their parent by table and
 * parent, not rowid (a table the migrations rebuild may number its rows anew).
 */
export function describeDryRun(path: string, run: DryRun): { out: string; code: 0 | 1 } {
  const integrity = isOk(run.integrity) ? [] : run.integrity
  const integrityBefore = isOk(run.integrityBefore) ? [] : run.integrityBefore
  const integrityOld = alreadyThere(integrity, integrityBefore)
  const keyOf = ({ table, parent }: ForeignKeyProblem) => `${table} → ${parent}`
  const foreignKeysOld = alreadyThere(run.foreignKeys.map(keyOf), run.foreignKeysBefore.map(keyOf))
  const newIntegrity = integrity.length > integrityOld
  const newForeignKeys = run.foreignKeys.length > foreignKeysOld
  const hadSome = integrityBefore.length > 0 || run.foreignKeysBefore.length > 0
  const lines = [
    `A dry run of the migrations on a copy of ${path} (the file itself is left as it is):`,
    ...(run.applied.length ? run.applied.map((done) => `- ${done}`) : ['- no migration to apply: the file is up to date']),
    ...(run.changed.length
      ? ['Rows, before → after:', ...run.changed.map((change) => `- ${describeChange(change)}`)]
      : ['Rows, before → after: no table changed']),
    ...(integrity.length
      ? [`integrity_check: ${plural(integrity.length, 'problem', 'problems')}${was(integrityOld, integrity.length)}`, ...listOf(integrity)]
      : [`integrity_check: ok${integrityBefore.length ? ` (before the migrations: ${plural(integrityBefore.length, 'problem', 'problems')})` : ''}`]),
    ...(run.foreignKeys.length
      ? [
          `foreign_key_check: ${plural(run.foreignKeys.length, 'row', 'rows')} whose parent row is not there${was(foreignKeysOld, run.foreignKeys.length)}`,
          ...listOf(run.foreignKeys.map(({ table, rowid, parent }) => `${table}, rowid ${rowid}: no row in ${parent}`)),
        ]
      : [
          `foreign_key_check: ok${run.foreignKeysBefore.length ? ` (before the migrations: ${plural(run.foreignKeysBefore.length, 'row', 'rows')} without their parent)` : ''}`,
        ]),
  ]
  const problems = [
    ...(run.lost.length ? [`rows were lost (${run.lost.map((change) => change.table).join(', ')})`] : []),
    ...(newIntegrity ? ['integrity_check found new problems'] : []),
    ...(newForeignKeys ? ['foreign_key_check found new rows without their parent'] : []),
  ]
  if (problems.length) return { out: [...lines, `Failed: ${problems.join(', ')}.`].join('\n'), code: 1 }
  const end =
    hadSome || integrity.length || run.foreignKeys.length
      ? 'No table lost rows, and the migrations made no new problem (the file had some before them: above).'
      : 'No table lost rows, and both checks pass.'
  return { out: [...lines, end].join('\n'), code: 0 }
}
