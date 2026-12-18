// Column types of the ORM's entities that keep the tables exactly as node:sqlite made them, so an existing SQLite file
// fits the entities as it is (orm.ts adopts it), while Postgres gets its own proper types.
import {
  DateType,
  ForeignKeyConstraintViolationException,
  raw,
  Type,
  type EntityManager,
  type EntityName,
  type EntityProperty,
  type FilterQuery,
  type Platform,
  type QueryOrderMap,
} from '@mikro-orm/core'
import { SqlitePlatform, type SqlEntityManager } from '@mikro-orm/sql'

/**
 * A calendar day, the string YYYY-MM-DD in code as everywhere in the app: TEXT in SQLite, date in Postgres. Postgres
 * hands dates back as the same string (MikroORM keeps them raw, no Date and so no time zone in between).
 */
export class DayType extends DateType {
  override getColumnType(prop: EntityProperty, platform: Platform) {
    return platform instanceof SqlitePlatform ? 'text' : super.getColumnType(prop, platform)
  }
}

/**
 * A number with a fraction (kg, cm): REAL in SQLite, double precision in Postgres (its real would lose digits).
 * Written as node:sqlite bound it: NaN as NULL, ±Infinity as infinity (both databases have it; JSON shows it as null).
 * MikroORM writes values into the SQL text, where NaN and Infinity would be names of columns ("no such column:
 * Infinity"); they come from absurd input (JSON's 1e999, a portion of 1e300 eaten 1e300 times), which the diary stored.
 */
export class RealType extends Type<number, number> {
  override getColumnType(_prop: EntityProperty, platform: Platform) {
    return platform instanceof SqlitePlatform ? 'real' : platform.getDoubleDeclarationSQL()
  }

  override convertToDatabaseValue(value: number, platform: Platform) {
    if (typeof value !== 'number' || Number.isFinite(value)) return value
    if (Number.isNaN(value)) return null as unknown as number
    // 9e999 is beyond a double, so SQLite reads it as infinity; Postgres takes 'Infinity' for a double precision.
    const sign = value < 0 ? '-' : ''
    return raw(platform instanceof SqlitePlatform ? `${sign}9e999` : `'${sign}Infinity'`) as unknown as number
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
  return isInteger(id) ? id : undefined
}

/** Postgres's largest integer. */
export const maxInteger = 2_147_483_647

/** A whole number in the range of Postgres's integer (-2^31 to 2^31 - 1). */
const isInteger = (value: number) => Number.isInteger(value) && value >= -maxInteger - 1 && value <= maxInteger

/**
 * Whether a value from a request is stored alike in an integer column of both databases. SQLite keeps 1.5 (or text)
 * as it came; Postgres rounds 1.5 to 2, so another row's id or another set, and refuses text that is no whole number
 * and numbers beyond its integer with an error. Whole numbers in its range (as JSON numbers or digits) pass; so do
 * NaN, null, undefined and what is neither number nor text, which the checks after answer alike already (NOT NULL,
 * assertBindable).
 */
export function storedAlike(value: unknown) {
  if (typeof value === 'string') return /^\d+$/.test(value) && Number(value) <= maxInteger
  if (typeof value === 'number') return Number.isNaN(value) || isInteger(value)
  return true
}

/**
 * Refuses ids from a request that are to be written as another row's (exercise_id, group_id, …) but would not be
 * stored alike (storedAlike) as no row has them: with the error SQLite's foreign key gave for them, so a 400
 * "FOREIGN KEY constraint failed" on both databases, before anything is written.
 */
export function assertForeignIds(...values: unknown[]) {
  if (!values.every(storedAlike)) throw new ForeignKeyConstraintViolationException(new Error('FOREIGN KEY constraint failed'))
}

/** A value node:sqlite binds to a statement's parameter: null, a number, a bigint, text or bytes. */
export const isBindable = (value: unknown) => value === null || ['number', 'bigint', 'string'].includes(typeof value) || ArrayBuffer.isView(value)

/**
 * Throws what node:sqlite threw for a value from a request it could not bind (undefined, true, an object): a TypeError,
 * so a 500 as before the ORM, before anything is written. values: the parameters of the statement the module ran
 * before, in their order. (The ORM would leave an undefined out, so the column's default or its NOT NULL would answer
 * instead; for an object node:sqlite's message was another one, still a 500.)
 */
export function assertBindable(...values: unknown[]) {
  const unbound = values.findIndex((value) => !isBindable(value))
  if (unbound >= 0) throw new TypeError(`Provided value cannot be bound to SQLite parameter ${unbound + 1}.`)
}

/**
 * A number from a request (Number(req.params.id)) as node:sqlite bound it: NaN as NULL. MikroORM writes the values
 * into the SQL text rather than binding them, and NaN there is no value at all ("no such column: NaN").
 */
export const asParameter = (value: number) => (Number.isNaN(value) ? null : value)

/**
 * Text in the order both databases sort it: SQLite's BINARY and Postgres's COLLATE "C" (orm.ts) compare the UTF-8
 * bytes, which is the order of the code points. JavaScript's < compares UTF-16 units, which differs for characters
 * beyond U+FFFF; so TypeScript that sorts or compares what SQL did uses this.
 */
export function compareText(a: string, b: string) {
  const left = a[Symbol.iterator]()
  const right = b[Symbol.iterator]()
  for (;;) {
    const x = left.next()
    const y = right.next()
    if (x.done || y.done) return x.done && y.done ? 0 : x.done ? -1 : 1
    const difference = x.value.codePointAt(0)! - y.value.codePointAt(0)!
    if (difference) return difference < 0 ? -1 : 1
  }
}

/**
 * The rows of entity that match where, as plain objects with the entity's property names (only fields, when given;
 * each different row once with distinct).
 * No entities: nothing is merged into the EntityManager's identity map, where a row read again after it changed can
 * keep values that have since become NULL (MikroORM merges only what isn't NULL), and nothing is hydrated, which
 * counts on long lists (the diary). Through the query builder, with its filters applied (orm.ts).
 */
export async function plainRows<T extends object, F extends keyof T & string = keyof T & string>(
  em: EntityManager,
  entity: EntityName<T>,
  where: FilterQuery<T>,
  options: { fields?: F[]; orderBy?: QueryOrderMap<T>; limit?: number; distinct?: boolean } = {},
): Promise<Pick<T, F>[]> {
  // (The builder's types want the fields and the condition of one known entity; these are any entity's.)
  const qb = (em as SqlEntityManager)
    .createQueryBuilder(entity)
    .select((options.fields ?? '*') as never)
    .where(where as never)
  if (options.distinct) qb.distinct()
  if (options.orderBy) qb.orderBy(options.orderBy)
  if (options.limit !== undefined) qb.limit(options.limit)
  await qb.applyFilters()
  return (await qb.execute('all')) as Pick<T, F>[]
}

/**
 * SQLite's sum() of a REAL column, in the order of values: Kahan-Babuska-Neumaier summation, NULLs left out; NULL when
 * no value is left, or when the sum is not a number (infinity plus minus infinity). For totals that must come out as
 * SQLite's sum() did, to the last bit.
 */
export function sqliteSum(values: Iterable<number | null | undefined>): number | null {
  let sum = 0
  let error = 0
  let count = 0
  for (const value of values) {
    if (value === null || value === undefined) continue
    count++
    const next = sum + value
    error += Math.abs(sum) > Math.abs(value) ? sum - next + value : value - next + sum
    sum = next
  }
  if (!count) return null
  const total = Number.isFinite(error) ? sum + error : sum
  return Number.isNaN(total) ? null : total
}

/** items per key (in the order of items, each list too): rows read at once for many dates or ids, then used per one. */
export function groupBy<T, K>(items: T[], key: (item: T) => K) {
  const groups = new Map<K, T[]>()
  for (const item of items) {
    const group = groups.get(key(item))
    if (group) group.push(item)
    else groups.set(key(item), [item])
  }
  return groups
}
