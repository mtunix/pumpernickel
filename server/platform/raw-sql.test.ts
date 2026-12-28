// Guard rails for SQL that the owner filter (owner.ts) does not reach: the server's code (not its tests, not the
// migrations) may write SQL by hand, take a query builder's SQL as text, or switch the filter off only in the files
// allowed below, each with the reason it can't read or write another person's rows. A query builder is fine (the
// app's EntityManager filters it when it runs), but a file that makes one calls applyFilters, as orm.ts asks.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = join(import.meta.dirname, '..', '..')

type Kind = 'sql' | 'text' | 'off' | 'builder'

/** What each kind is, and how it is found in a line of code (comments left out). */
const rules: { kind: Kind; what: string; pattern: RegExp }[] = [
  {
    kind: 'sql',
    what: 'SQL by hand (no filter reaches it)',
    // the connection, Kysely, execute with SQL (a query builder's execute takes 'all', 'run' or 'get'), raw SQL,
    // node:sqlite (imported, or a statement of SQL text prepared or run on one)
    pattern:
      /getKysely|getConnection\(|\.execute\((?!\s*\)|\s*['"`](all|run|get)['"`])|\braw\(|^import (?!type )[^;]*from 'node:sqlite'|\.(prepare|exec)\(\s*['"`]/,
  },
  {
    kind: 'text',
    what: "a query builder's SQL as text (run elsewhere, unfiltered)",
    pattern: /\.(getQuery|getFormattedQuery|getNativeQuery|getKnexQuery|getKysely)\(/,
  },
  { kind: 'off', what: 'the owner filter switched off', pattern: /filters:\s*(false|\{[^}]*\bowner:\s*(false|\{))/ },
]

/**
 * The files allowed some kind, and why each is owner-safe. Keep it short: new code goes through the EntityManager.
 * (A file here that no longer needs it fails too, so the list stays true.)
 */
const allowed: Record<string, { kinds: Kind[]; reason: string }> = {
  'server/platform/orm.ts': { kinds: ['sql'], reason: '`select 1` to connect (health check, sqliteConnection): reads no table' },
  'server/platform/orm-sqlite.ts': {
    kinds: ['sql'],
    reason: 'the connection of the SQLite driver (node:sqlite)',
  },
  'server/platform/owner.ts': {
    kinds: ['sql'],
    reason: "inTurn locks the person's own row in users (by its id, a lock MikroORM has no name for): reads nothing else",
  },
  'server/platform/sqlite-driver.ts': { kinds: ['sql'], reason: 'the schema the SQLite driver reads (pragma foreign_key_list): no rows' },
  'server/platform/orm-types.ts': { kinds: ['sql'], reason: 'raw() only writes ±Infinity as a value (RealType); plainRows is a filtered query builder' },
  'server/export/export.ts': { kinds: ['sql'], reason: "raw() only quotes column names in a filtered query builder (applyFilters, the person's rows)" },
  'server/platform/legacy-schema.ts': {
    kinds: ['sql'],
    reason: 'adopts a file from before the ORM, before any migration: there are no people yet (the users migration gives every row to the first)',
  },
  'server/platform/backup.ts': { kinds: ['sql'], reason: 'copies the SQLite file page by page (node:sqlite backup()): no SQL, reads no rows' },
  'server/platform/row-counts.ts': {
    kinds: ['sql'],
    reason:
      "counts each table's rows of a file and runs SQLite's checks (the deploy's comparison): reads no row, writes nothing (query_only, or read-only beside a -wal)",
  },
  'server/food-data/database.ts': { kinds: ['sql'], reason: "foods.db, the reference foods: a file of its own, nobody's data" },
  'server/food-data/database-writer.ts': { kinds: ['sql'], reason: "makes foods.db (reference foods, nobody's)" },
  'server/food-data/database-file.ts': {
    kinds: ['sql'],
    reason: "makes the import's foods.db, copying a source from the last one (reference foods, nobody's)",
  },
  'server/food-data/store.ts': { kinds: ['sql'], reason: "opens foods.db (reference foods, nobody's)" },
  'server/food-data/import.ts': { kinds: ['sql'], reason: "builds foods.db (reference foods, nobody's)" },
  'server/food-data/import-country.ts': { kinds: ['sql'], reason: "the import job's country from instance_settings (the instance's, nobody's), read-only" },
  'server/testing/test-databases.ts': { kinds: ['sql'], reason: 'tests only: empties and makes test databases (truncate, schemas, node:sqlite copies)' },
  'server/testing/test-pglite.ts': { kinds: ['sql'], reason: "tests only: the connection's PGlite, to save a copy of a migrated one (no rows)" },
}

/** The files of the server's code: .ts under server/, not tests (*.test.ts) and not the migrations. */
function serverFiles(dir = join(root, 'server')): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'migrations' ? [] : serverFiles(path)
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : []
  })
}

/** Lines of code without comments (// to the end of a line, and /* … *\/ blocks), with their numbers. */
function codeLines(text: string) {
  let inBlock = false
  return text.split('\n').map((line, index) => {
    let code = line
    if (inBlock) {
      const end = code.indexOf('*/')
      if (end < 0) return { number: index + 1, code: '' }
      code = code.slice(end + 2)
      inBlock = false
    }
    code = code.replace(/\/\*.*?\*\//g, '')
    const start = code.search(/(^|\s)\/\*/)
    if (start >= 0) {
      code = code.slice(0, start)
      inBlock = true
    }
    return { number: index + 1, code: code.replace(/(^|\s)\/\/.*$/, '') }
  })
}

/** What a file's code does that the owner filter does not reach: kind and line. */
export function findings(text: string) {
  const lines = codeLines(text)
  const found: { kind: Kind; line: number; code: string }[] = []
  for (const { number, code } of lines) for (const rule of rules) if (rule.pattern.test(code)) found.push({ kind: rule.kind, line: number, code: code.trim() })
  const builders = lines.filter(({ code }) => /createQueryBuilder\(/.test(code))
  if (builders.length && !lines.some(({ code }) => /applyFilters\(/.test(code)))
    for (const { number, code } of builders) found.push({ kind: 'builder', line: number, code: code.trim() })
  return found
}

test('finds SQL by hand, SQL as text, the filter switched off and a query builder never filtered', () => {
  expect(findings("await em.getConnection().execute('select * from weights')").map((f) => f.kind)).toEqual(['sql'])
  expect(findings('await em.execute(`delete from weights`)').map((f) => f.kind)).toEqual(['sql'])
  expect(findings("const db = em.getKysely()\nimport { DatabaseSync } from 'node:sqlite'").map((f) => f.kind)).toEqual(['sql', 'text', 'sql'])
  expect(findings("db.prepare('SELECT * FROM weights').all()\ndb.exec(`DELETE FROM weights`)").map((f) => f.kind)).toEqual(['sql', 'sql'])
  expect(
    findings("await qb.execute('all')\nawait qb.execute()\nawait qb.applyFilters()\nimport type { DatabaseSync } from 'node:sqlite'\n/x/.exec(text)"),
  ).toEqual([])
  expect(findings('const sql = qb.getFormattedQuery()').map((f) => f.kind)).toEqual(['text'])
  expect(findings('em.find(Weight, {}, { filters: false })\nem.find(Weight, {}, { filters: { owner: false } })').map((f) => f.kind)).toEqual(['off', 'off'])
  expect(findings("em.createQueryBuilder(Weight).select('*').execute('all')").map((f) => f.kind)).toEqual(['builder'])
  expect(findings("// em.getConnection().execute('select 1')\n/* getKysely()\n raw(x) */ const a = 'http://x'")).toEqual([])
})

test('server code goes around the owner filter only in the allowed files, each for its reason', () => {
  const unexpected: string[] = []
  const used = new Map<string, Set<Kind>>()
  for (const path of serverFiles()) {
    const file = relative(root, path).split('\\').join('/')
    for (const finding of findings(readFileSync(path, 'utf8'))) {
      used.set(file, (used.get(file) ?? new Set()).add(finding.kind))
      if (!allowed[file]?.kinds.includes(finding.kind))
        unexpected.push(
          `${file}:${finding.line}: ${rules.find((rule) => rule.kind === finding.kind)?.what ?? 'a query builder without applyFilters'}: ${finding.code}`,
        )
    }
  }
  expect(unexpected).toEqual([])
  // Every entry still needed, for every kind it allows.
  const stale = Object.entries(allowed).flatMap(([file, { kinds }]) => kinds.filter((kind) => !used.get(file)?.has(kind)).map((kind) => `${file} ${kind}`))
  expect(stale).toEqual([])
})
