// Column types of the ORM's entities that keep the tables exactly as node:sqlite made them, so an existing SQLite file
// fits the entities as it is (orm.ts adopts it), while Postgres gets its own proper types.
import { DateType, Type, type EntityProperty, type Platform } from '@mikro-orm/core'
import { SqlitePlatform } from '@mikro-orm/sql'

/**
 * A calendar day, the string YYYY-MM-DD in code as everywhere in the app: TEXT in SQLite, date in Postgres. Postgres
 * hands dates back as the same string (MikroORM keeps them raw, no Date and so no time zone in between).
 */
export class DayType extends DateType {
  override getColumnType(prop: EntityProperty, platform: Platform) {
    return platform instanceof SqlitePlatform ? 'text' : super.getColumnType(prop, platform)
  }
}

/** A number with a fraction (kg, cm): REAL in SQLite, double precision in Postgres (its real would lose digits). */
export class RealType extends Type<number, number> {
  override getColumnType(_prop: EntityProperty, platform: Platform) {
    return platform instanceof SqlitePlatform ? 'real' : platform.getDoubleDeclarationSQL()
  }

  // pg hands double precision back as a number already; SQLite too. Null stays null (Number(null) would be 0).
  override convertToJSValue(value: number) {
    return value === null || value === undefined ? value : Number(value)
  }

  override compareAsType() {
    return 'number'
  }
}

/**
 * A yes/no flag stored as 0 or 1 (favourite, archived, optional, …): INTEGER in SQLite, as node:sqlite made them, and
 * smallint in Postgres, not boolean. Code and answers see the number 0 or 1 on both (pg hands smallint back as a
 * number), so a row read through the ORM is the row node:sqlite gave, `archived = 0` in SQL works on both, and the
 * defaults (DEFAULT 0) are the same text. A Postgres boolean would hand back true/false and refuse `= 0` and sum().
 */
export class FlagType extends Type<number, number> {
  override getColumnType(_prop: EntityProperty, platform: Platform) {
    return platform instanceof SqlitePlatform ? 'integer' : 'smallint'
  }

  override convertToJSValue(value: number) {
    return value === null || value === undefined ? value : Number(value)
  }

  override compareAsType() {
    return 'number'
  }
}

/**
 * A row id from a request (a route's :id) as a number both databases can compare with an id column, else undefined:
 * such a value names no row. SQLite found nothing for Number('abc') (NaN) or 1.5; Postgres refuses them, and numbers
 * beyond its integer, with an error.
 */
export function rowId(value: unknown): number | undefined {
  const id = Number(value)
  return Number.isInteger(id) && id >= -2_147_483_648 && id <= 2_147_483_647 ? id : undefined
}
