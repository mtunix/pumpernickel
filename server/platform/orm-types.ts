// Column types of the ORM's entities that keep the tables exactly as node:sqlite made them, so an existing SQLite file
// fits the entities as it is (orm.ts adopts it), while Postgres gets its own proper types.
import {
  CheckConstraintViolationException,
  DateType,
  raw,
  Type,
  type EntityData,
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
 * Infinity"); they come from absurd input (a food's portion of 1e999), and from the diary before amounts had a limit.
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
 * beyond its integer, with an error. A body's id too: a number or text, never true or [1] (Number() makes them 1).
 */
export function rowId(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined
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

/** A value node:sqlite binds to a statement's parameter: null, a number, a bigint, text or bytes. */
export const isBindable = (value: unknown) => value === null || ['number', 'bigint', 'string'].includes(typeof value) || ArrayBuffer.isView(value)

/**
 * Throws a TypeError (a 500, as node:sqlite's before the ORM) when a value from a request can't be stored (undefined,
 * true, an object), before anything is written: the ORM would leave an undefined out, so the column's default or its
 * NOT NULL would answer instead. In any order; only for values no check before it has refused. An infinite number (JSON's
 * 1e999) is refused as a CHECK would (400): written into the SQL text, it was no value at all.
 */
export function assertBindable(...values: unknown[]) {
  if (!values.every(isBindable)) throw new TypeError("A value sent can't be stored: it is neither text nor a number.")
  if (values.some((value) => value === Infinity || value === -Infinity)) throw new CheckConstraintViolationException(new Error('An infinite number'))
}

// Text in the order both databases sort it: shared/, for the client too; here as the server's code has it.
export { compareText } from '../../shared/text.ts'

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
 * Inserts a row unless one with its key, or a unique value of it, is there already: that one stays as it is, also when
 * both are asked for at once. The id of the new row (if its table has one); undefined when there was one. (INSERT … ON
 * CONFLICT DO NOTHING through the query builder: em.insert has none. A row its other checks refuse is an error as ever.)
 */
export async function insertIfNew<T extends object>(em: EntityManager, entity: EntityName<T>, row: EntityData<T>): Promise<{ id?: number } | undefined> {
  const qb = (em as SqlEntityManager)
    .createQueryBuilder(entity)
    .insert(row as never)
    .onConflict()
    .ignore()
  await qb.applyFilters()
  const { affectedRows, row: inserted } = await qb.execute('run')
  return affectedRows ? { id: inserted?.id as number | undefined } : undefined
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

/** How many rows one statement writes (batches): enough that a statement's own time no longer counts, and its SQL stays small. */
const batchSize = 200

/** items in batches, for insertMany and upsertMany: each is one statement, where a row by itself is several. */
export function batches<T>(items: T[]) {
  return Array.from({ length: Math.ceil(items.length / batchSize) }, (_, i) => items.slice(i * batchSize, (i + 1) * batchSize))
}
