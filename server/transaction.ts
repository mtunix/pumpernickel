// The one way to group writes in training.db: all or nothing, and it nests, so a module's write function that needs
// a transaction of its own (createFood: the food with its portions and barcodes) also works inside a bigger one
// (a recipe, the ONT import).
import type { DatabaseSync } from 'node:sqlite'

/**
 * Runs work (synchronous) all or nothing. Outside a transaction it starts one and commits it at the end; inside one
 * it is a savepoint. When work throws, its own changes are rolled back and the error goes on: uncaught by the outer
 * work, the outer transaction rolls back too; caught there, the outer work goes on without the inner changes.
 */
export function inTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('SAVEPOINT work')
  try {
    const result = work()
    db.exec('RELEASE work') // the outermost one commits
    return result
  } catch (error) {
    // SQLite may have rolled back the whole transaction already (e.g. disk full); then there is no savepoint left.
    if (db.isTransaction) db.exec('ROLLBACK TO work; RELEASE work')
    throw error
  }
}
