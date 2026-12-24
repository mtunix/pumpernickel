// What a person reads when the database refuses what they sent: a message per kind of constraint, in their language and
// the same on both databases, never the database's own words. Routes check what they can and say it better; this is
// for the rest (app.ts answers it with a 400).
import {
  CheckConstraintViolationException,
  ForeignKeyConstraintViolationException,
  NotNullConstraintViolationException,
  UniqueConstraintViolationException,
  type MetadataStorage,
} from '@mikro-orm/core'
import { t } from '../../shared/i18n/index.ts'

/** Thrown by owner.ts for a write naming a row the person doesn't have: entity is the class name of the row's table. */
export class NoSuchRow extends ForeignKeyConstraintViolationException {
  readonly entity: string
  constructor(entity: string) {
    super(new Error(`FOREIGN KEY constraint failed: no such ${entity}`))
    this.entity = entity
  }
}

/** The rows a request can name by an id the route doesn't look up itself. */
const noSuch: Record<string, () => string> = {
  Exercise: () => t().training.noSuchExercise,
  MuscleGroup: () => t().training.noSuchGroup,
}

/**
 * The message for a constraint a write broke; undefined for a server fault. (Any other error of SQLite's is still
 * answered with its text, as it always was, where Postgres's is a fault: a full disk, a trigger's refusal.)
 */
export function refusalText(error: unknown, tables: MetadataStorage): string | undefined {
  if (error instanceof UniqueConstraintViolationException) return t().nameTaken
  if (error instanceof NoSuchRow && noSuch[error.entity]) return noSuch[error.entity]()
  if (error instanceof ForeignKeyConstraintViolationException) return t().refused.reference
  if (error instanceof NotNullConstraintViolationException) return t().refused.missing(missingField(error, tables))
  if (error instanceof CheckConstraintViolationException) return t().refused.notAllowed(checkedField(error, tables))
  return (error as { code?: string }).code === 'ERR_SQLITE_ERROR' ? (error as Error).message : undefined
}

/** What Postgres adds to an error; SQLite has it in the message only ("NOT NULL constraint failed: profile.goal"). */
type Details = { table?: string; column?: string; constraint?: string }

/** The field, as the API names it, of a table's column. */
const fieldOf = (tables: MetadataStorage, table: string, column: string) =>
  [...tables.getAll().values()].find((meta) => meta.tableName === table)?.props.find((prop) => prop.fieldNames?.[0] === column)?.name

function missingField(error: Error & Details, tables: MetadataStorage) {
  const [, table, column] = /NOT NULL constraint failed: (\w+)\.(\w+)/.exec(error.message) ?? [undefined, error.table, error.column]
  return table && column ? fieldOf(tables, table, column) : undefined
}

/** The field of a CHECK by its name, <table>_<column>_check (entities.ts); undefined for one on several, or unnamed. */
function checkedField(error: Error & Details, tables: MetadataStorage) {
  const name = error.constraint ?? /CHECK constraint failed: (\w+)$/.exec(error.message)?.[1]
  const table = [...tables.getAll().values()].find((meta) => meta.checks.some((check) => check.name === name))?.tableName
  return name && table ? fieldOf(tables, table, name.slice(table.length + 1, -'_check'.length)) : undefined
}
