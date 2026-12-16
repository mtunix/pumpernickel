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
