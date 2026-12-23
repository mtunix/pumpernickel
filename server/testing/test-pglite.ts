// PGlite for the tests (test-databases.ts: TEST_DATABASE_URL=pglite, and the tests on every database), one per test
// file. Making one is initdb in WebAssembly and then the migrations: ~2.5 s on a laptop, and 18 files did it in each
// run. So a migrated PGlite's data directory is saved (node_modules/.cache/pumpernickel-tests, ~45 MB) and each file
// starts from that copy (~0.5 s). The copy's name is a hash of the Postgres migrations and the versions of PGlite and
// the migrator: a changed or new migration, or a new PGlite, makes a new copy and removes the others. migrate() still
// runs on a PGlite started from a copy (finding nothing to do), so a copy is never behind the migrations.
// Files running at the same time that find no copy each make one, as before, and save it whole (written aside, then
// renamed), so none reads a copy half written.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MikroORM } from '@mikro-orm/core'
import { PgliteDriver } from '@mikro-orm/pglite'
import type { PGlite } from '@electric-sql/pglite'
import { baseOptions, migrate, type Orm } from '../platform/orm.ts'

const modules = join(import.meta.dirname, '..', '..', 'node_modules')
/** Where the copies are kept. */
export const pgliteCache = join(modules, '.cache', 'pumpernickel-tests')

const migrations = join(import.meta.dirname, '..', 'migrations', 'postgres')

/** The name of the copy for these migrations and versions. */
function copyName() {
  const hash = createHash('sha256')
  for (const name of ['@electric-sql/pglite', '@mikro-orm/pglite', '@mikro-orm/migrations']) {
    const { version } = JSON.parse(readFileSync(join(modules, name, 'package.json'), 'utf8')) as { version: string }
    hash.update(`${name}@${version}\n`)
  }
  for (const file of readdirSync(migrations).sort()) hash.update(`${file}\n`).update(readFileSync(join(migrations, file)))
  return `pglite-${hash.digest('hex').slice(0, 16)}.tar`
}

const pgliteOf = async (orm: Orm) => (await (orm.em.getConnection() as unknown as { getNativeClient(): Promise<PGlite> }).getNativeClient())!

/** A new PGlite in memory, migrated: from the copy in cacheDir if there is one, else made and saved there. */
export async function migratedPglite(cacheDir = pgliteCache): Promise<Orm> {
  const file = join(cacheDir, copyName())
  const copy = existsSync(file) ? new Blob([readFileSync(file)]) : undefined
  const orm = (await MikroORM.init({
    ...baseOptions('postgres'),
    driver: PgliteDriver,
    dbName: 'memory://',
    ...(copy && { driverOptions: { loadDataDir: copy } }),
  })) as Orm
  await migrate(orm)
  if (!copy) await save(await pgliteOf(orm), cacheDir, file)
  return orm
}

/**
 * Another ORM on orm's PGlite (one migratedPglite made): its own connection to the same data, for a test of its own
 * (test-databases.ts); closing it leaves the PGlite open, which is orm's to close.
 */
export async function pgliteOrmOn(orm: Orm): Promise<Orm> {
  return (await MikroORM.init({ ...baseOptions('postgres'), driver: PgliteDriver, dbName: 'memory://', driverOptions: { pglite: await pgliteOf(orm) } })) as Orm
}

/** pglite's data directory as file (written aside, then renamed), the other copies removed. */
async function save(pglite: PGlite, cacheDir: string, file: string) {
  mkdirSync(cacheDir, { recursive: true })
  const aside = `${file}.${randomUUID()}.part`
  writeFileSync(aside, Buffer.from(await (await pglite.dumpDataDir('none')).arrayBuffer()))
  renameSync(aside, file)
  for (const other of readdirSync(cacheDir)) {
    if (/^pglite-[0-9a-f]+\.tar$/.test(other) && join(cacheDir, other) !== file) rmSync(join(cacheDir, other), { force: true })
  }
}
