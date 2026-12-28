// The options of the ORM that need no file and no server: the entities, whose rows a query reads, what only Postgres
// needs. orm.ts opens the databases with them and says how the modules use the ORM.
import { ReferenceKind, type MetadataStorage, type Options, type Platform } from '@mikro-orm/core'
import { Migrator } from '@mikro-orm/migrations'
import { SqlitePlatform } from '@mikro-orm/sql'
import { OwnedEntityManager, OwnerCheck, ownerFilter } from './owner.ts'
import { entities, ownedEntities } from '../entities.ts'

/**
 * What only Postgres needs, set here once for all entities (SQLite has no collation "C" and no TRIM(BOTH FROM …)):
 * - every text column is COLLATE "C": compared and ordered byte by byte, as SQLite's BINARY does, whatever the
 *   database's own collation is. So ORDER BY name, min(), unique names and comparisons come out as in SQLite (with a
 *   language's collation "b" < "B" < "c", and the order would change with the server's locale);
 * - a CHECK's trim(x) is written as TRIM(BOTH FROM x), the same function, which is how Postgres hands it back: else the
 *   drift check and every new migration would see the CHECK as changed.
 */
function forPostgres(storage: MetadataStorage, platform: Platform) {
  if (platform instanceof SqlitePlatform) return
  for (const meta of storage.getAll().values()) {
    for (const prop of meta.props) if (prop.kind === ReferenceKind.SCALAR && prop.columnTypes?.[0] === 'text') prop.collation = 'C'
    for (const check of meta.checks)
      if (typeof check.expression === 'string') check.expression = check.expression.replace(/\btrim\((\w+)\)/g, 'TRIM(BOTH FROM $1)')
  }
}

/**
 * What every ORM on the app's tables has, whatever the database and wherever it runs; whoever makes one adds its driver
 * and where its migrations are (orm.ts: the folders). New ones for each ORM, which changes what it is given.
 */
export const commonOptions = () =>
  ({
    entities,
    // Every query of someone's data only theirs, every new row theirs (owner.ts).
    // (A SqlEntityManager for both drivers: its type wants each driver's own subclass of it, which adds nothing used here.)
    entityManager: OwnedEntityManager as never,
    filters: { owner: ownerFilter(ownedEntities) },
    // Not a join to every referenced row to apply its filter (a set's exercise, a diary entry's food): each table has
    // its own user_id, which the filter checks; the joins only cost time (the history of 8 weeks took twice as long).
    autoJoinRefsForFilters: false,
    subscribers: [new OwnerCheck()],
    extensions: [Migrator],
    discovery: { afterDiscovered: forPostgres },
  }) satisfies Partial<Options>
