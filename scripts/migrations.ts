// npm run migrations -- check: fails when the entities and the migrations disagree, for SQLite and for Postgres.
// npm run migrations -- create [name]: writes the migration that brings both up to the entities, one per database
// (server/migrations/sqlite, server/migrations/postgres; the first one is the baseline).
// Both run on throwaway databases: SQLite in memory and Postgres as PGlite (Postgres compiled to WebAssembly), so no
// database server is needed, in CI neither. Not MikroORM's CLI (@mikro-orm/cli): it checks one database per config
// and only the entities against the snapshot, where this also runs the migrations and compares what they made; and
// it loads a .ts config with any TypeScript loader it finds (jiti, here through Vite) unless
// MIKRO_ORM_CLI_PREFER_TS=false leaves it to Node.
import { DatabaseSync } from 'node:sqlite'
import { MikroORM } from '@mikro-orm/core'
import type { Migrator } from '@mikro-orm/migrations'
import { PgliteDriver } from '@mikro-orm/pglite'
import { baseOptions, sqliteOptions, type Orm } from '../server/orm.ts'

const databases = {
  sqlite: async () => MikroORM.init(sqliteOptions(new DatabaseSync(':memory:'))),
  postgres: async () => MikroORM.init({ ...baseOptions('postgres'), driver: PgliteDriver, dbName: 'memory://' }),
}

/** The differences, as SQL, for kind: entities against the snapshot and against what the migrations make. */
async function drift(kind: keyof typeof databases) {
  const orm = (await databases[kind]()) as Orm
  try {
    const migrator = orm.migrator as Migrator
    const problems = []
    // The snapshot (schema.json in the folder) is what the last migration was made from: entities that differ from it
    // need a new migration.
    if (await migrator.checkSchema()) problems.push('the entities differ from the snapshot: npm run migrations -- create')
    // And the migrations themselves, run on an empty database, must make what the entities describe.
    await migrator.up()
    const left = await orm.schema.getUpdateSchemaSQL({ wrap: false })
    if (left.trim()) problems.push(`after the migrations, the database still needs:\n${left.trim()}`)
    return problems
  } finally {
    await orm.close()
  }
}

async function create(kind: keyof typeof databases, name: string | undefined) {
  const orm = (await databases[kind]()) as Orm
  try {
    const migrator = orm.migrator as Migrator
    const first = (await migrator.getPending()).length === 0
    await migrator.up()
    const result = first
      ? await migrator.createInitial(undefined, name ?? 'baseline')
      : await migrator.create(undefined, false, false, name)
    return result.fileName || null
  } finally {
    await orm.close()
  }
}

const [command, name] = process.argv.slice(2)
if (command === 'check') {
  let failed = false
  for (const kind of ['sqlite', 'postgres'] as const) {
    const problems = await drift(kind)
    console.log(`${kind}: ${problems.length ? problems.join('\n') : 'migrations match the entities'}`)
    failed ||= problems.length > 0
  }
  process.exitCode = failed ? 1 : 0
} else if (command === 'create') {
  for (const kind of ['sqlite', 'postgres'] as const) console.log(`${kind}: ${(await create(kind, name)) ?? 'no changes'}`)
} else {
  console.error('Usage: node scripts/migrations.ts check | create [name]')
  process.exitCode = 1
}
