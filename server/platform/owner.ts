// Whose rows: every table of someone's data has user_id (the property userId, owner() below), and every EntityManager
// that reads or writes them is one person's (asUser). Two parts, both on by themselves:
// - Reading, changing, deleting: the filter "owner" (ownerFilter) adds `user_id = <the person>` to every query of such
//   an entity: find, findOne, count, nativeUpdate, nativeDelete, and the query builder (which OwnedEntityManager makes
//   apply it before it runs, also when the code forgot applyFilters). Without a person the query throws: an
//   EntityManager nobody was set on never sees all rows, nor none.
// - Writing: OwnedEntityManager gives every new row the person's user_id (insert, insertMany, upsert, upsertMany,
//   create, the query builder's insert), and refuses a row written as someone else's, an upsert whose conflict target
//   lacks user_id (it could change another person's row), switching the filter off or giving it another person.
//   Changes and deletes of loaded entities (flush) are checked too (OwnerCheck).
// - Ids of other rows a write names (a set's exerciseId, an ingredient's foodId, a link's groupId, …): looked up
//   through the same filter before anything is written (checkReferences), so one of another person's rows is refused
//   as an id no row has (NoSuchRow, a foreign-key error: refusals.ts). The foreign keys are on the id alone
//   (a composite one with user_id breaks MikroORM's queries), so the database itself would take another person's.
// What goes around all of it: SQL by hand (em.execute, em.getKysely, the connection's execute) and the query builder's
// getQuery/getFormattedQuery/as a subquery. Such SQL must name user_id itself (none of the
// app's touches someone's data: orm.ts; inTurn's locks the person's own row in users).
import {
  EntityManager,
  ReferenceKind,
  Utils,
  type EntityMetadata,
  type EntityName,
  type EntityProperty,
  type EventArgs,
  type EventSubscriber,
  type FilterDef,
} from '@mikro-orm/core'
import { QueryType, SqlEntityManager, SqlitePlatform, type QueryBuilder } from '@mikro-orm/sql'
import { p } from '@mikro-orm/core'
import { rowId, storedAlike } from './orm-types.ts'
import { NoSuchRow } from './refusals.ts'
import { User } from './users.ts'
import type { Orm } from './orm.ts'

/** The type of owner() for the code: a string the code needn't give when it writes (OwnedEntityManager does). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- only its type is used (typeof ownerShape, below)
const ownerShape = () => p.string().onCreate(() => '')

/**
 * The property of a person's rows: user_id, the person they belong to; their rows go with them (ON DELETE CASCADE).
 * (Typed as ownerShape: MikroORM's type of a mapToPk relation is never optional when writing.)
 */
export const owner = () =>
  p.manyToOne(User).mapToPk().fieldName('user_id').deleteRule('cascade').updateRule('no action') as unknown as ReturnType<typeof ownerShape>

export type Owner = { userId: string }

/** Thrown for a read or write of someone's data on an EntityManager no person was set on (asUser). */
export class NoUser extends Error {
  constructor() {
    super('No person is set on this EntityManager (asUser): their rows can be neither read nor written.')
  }
}

/** Thrown for a write or a query that would reach another person's rows. */
export class NotYours extends Error {}

/** Whether rows of meta are someone's: they have the userId of owner(). */
export const isOwned = (meta: EntityMetadata | undefined) => meta?.properties.userId?.kind === ReferenceKind.MANY_TO_ONE

/** The filter: user_id = the person set on the EntityManager (asUser); throws without one. On for every owned entity. */
export function ownerFilter(entities: EntityName[]): FilterDef {
  return {
    name: 'owner',
    default: true,
    args: false, // (so that cond says it when there is no person, not MikroORM's own error)
    entity: entities,
    cond: (args: Owner) => {
      if (typeof args?.userId !== 'string' || !args.userId) throw new NoUser()
      return { userId: args.userId }
    },
  }
}

/** em is from now on the person userId's (also the forks made of it); returns em. */
export function asUser<T extends EntityManager>(em: T, userId: string) {
  em.setFilterParams('owner', { userId } satisfies Owner)
  return em
}

/** The person em is (asUser); throws NoUser without one. */
export function userOf(em: EntityManager) {
  const userId = personOf(em)
  if (!userId) throw new NoUser()
  return userId
}

/**
 * fn in a transaction, one at a time for each person: for a change that reads what it goes by first, so that the same
 * request twice, or two at the same moment, end as if one had come after the other. On Postgres two transactions would
 * both read what was there before either (READ COMMITTED): there the person's row in users is locked until the end. On
 * SQLite one transaction waits for the other anyway, and it has no such lock. Only against others in here.
 *
 * FOR NO KEY UPDATE, by hand: the locks MikroORM has (FOR UPDATE) also stop every other request that writes a row of
 * the person's, as its foreign key looks at users; one that holds what fn needs next would then wait for fn, and fn
 * for it (a deadlock, 500).
 */
export const inTurn = <T>(em: EntityManager, fn: (em: EntityManager) => Promise<T>): Promise<T> =>
  em.transactional(async (em) => {
    const userId = userOf(em)
    if (!(em.getPlatform() instanceof SqlitePlatform)) await (em as SqlEntityManager).execute('select id from users where id = ? for no key update', [userId])
    return fn(em)
  })

/** The person em is (asUser), or undefined: a request nobody is signed in for (server/auth/). */
export const personOf = (em: EntityManager): string | undefined => (em.getFilterParams('owner') as Owner | undefined)?.userId || undefined

/** An EntityManager of its own for the person userId: for work outside requests (reminders, start-up). */
export const userEm = (orm: Orm, userId: string) => asUser(orm.em.fork(), userId)

/**
 * Inside a transaction (em is the one it hands in): an EntityManager of the person userId in the same transaction,
 * with an identity map of its own (so one person's entities are never returned to another). Not orm.em.fork(): on
 * SQLite that would wait for the transaction's connection forever.
 */
export const userEmIn = (em: EntityManager, userId: string) => asUser(em.fork({ keepTransactionContext: true }), userId)

type Data = Record<string, unknown>

/**
 * data (a row or an entity) with the person's user_id: refused when it names another person, also in a key of
 * several columns that includes user_id (set_details → set_logs).
 */
function owned<T>(em: EntityManager, meta: EntityMetadata, data: T): T {
  if (!isOwned(meta) || data === null || typeof data !== 'object') return data
  const userId = userOf(em)
  const row = data as Data
  checkOwner(meta, row, userId)
  if (Utils.isEntity(data)) {
    row.userId ??= userId
    return data
  }
  return { ...row, userId } as T
}

/** Refuses a row (or changes of one) naming a person other than userId, in userId or in a key that includes user_id. */
function checkOwner(meta: EntityMetadata, row: Data, userId: string) {
  if (row.userId !== undefined && row.userId !== userId) throw new NotYours(`A ${meta.className} can't be written as another person's.`)
  for (const prop of meta.relations) {
    const column = prop.fieldNames.indexOf('user_id')
    if (prop.name === 'userId' || column < 0 || row[prop.name] === undefined) continue
    const value = row[prop.name]
    if (!Array.isArray(value) || value[column] !== userId)
      throw new NotYours(`${meta.className}.${prop.name} must be the person's own key: [${prop.fieldNames.join(', ')}].`)
  }
}

/**
 * Refuses an upsert that could change another person's row: its conflict target (onConflictFields, else the primary
 * key, which must be given in full) must include user_id.
 */
function checkConflictTarget(meta: EntityMetadata, rows: Data[], fields: unknown) {
  if (fields !== undefined) {
    if (Array.isArray(fields) && fields.some((field) => meta.properties[field]?.fieldNames.includes('user_id'))) return
    throw new NotYours(`An upsert of ${meta.className} needs user_id in onConflictFields.`)
  }
  const keys = meta.getPrimaryProps()
  if (!keys.some((prop) => prop.fieldNames.includes('user_id')))
    throw new NotYours(`An upsert of ${meta.className} by its primary key could change another person's row: give onConflictFields with userId.`)
  if (rows.some((row) => keys.some((prop) => row[prop.name] === undefined)))
    throw new NotYours(`An upsert of ${meta.className} needs its whole primary key (${meta.primaryKeys.join(', ')}).`)
}

/**
 * The relations of meta that name a row of someone's data by its id (exerciseId, foodId, groupId, planId, …): not
 * user_id itself, nor a key that includes it (set_details → set_logs: checkOwner). Every such row has an integer id.
 */
const referencesOf = (meta: EntityMetadata): EntityProperty[] =>
  meta.relations.filter((prop) => prop.name !== 'userId' && !prop.fieldNames.includes('user_id') && isOwned(prop.targetMeta))

/**
 * Refuses rows that name another person's row: every id in a relation of referencesOf(meta) is looked up through em,
 * whose owner filter finds only the person's rows (one query per relation, for all rows at once). One that isn't
 * found is refused as an id no row has is (NoSuchRow: 400, "There is no such exercise."), so the answer doesn't tell
 * whether it is someone else's, before anything is written. A value no row can have as its id (NaN, 1.5,
 * 'abc', beyond Postgres's integer) is refused alike, so no database rounds it to another row's (storedAlike); null
 * names none: the NOT NULL's.
 */
async function checkReferences(em: EntityManager, meta: EntityMetadata, rows: Data[]) {
  for (const prop of referencesOf(meta)) {
    const ids = new Set<number>()
    const target = prop.targetMeta!
    for (const row of rows) {
      const value = row[prop.name]
      if (value === null || value === undefined) continue
      const id = storedAlike(value) ? rowId(value) : undefined
      if (id === undefined) throw new NoSuchRow(target.className)
      ids.add(id)
    }
    if (!ids.size) continue
    const found = await em.count(target.class, { [target.primaryKeys[0]]: { $in: [...ids] } })
    if (found < ids.size) throw new NoSuchRow(target.className)
  }
}

/** Refuses filter options that would switch the owner filter off for meta or give it another person's id. */
function checkFilterOptions(meta: EntityMetadata, options: unknown) {
  if (options === undefined || options === true) return
  // (A list of filter names switches no filter off: the ones on by default stay on.)
  const off = options === false || (Utils.isPlainObject(options) && 'owner' in (options as Data) && (options as Data).owner !== true)
  if (off) throw new NotYours(`The owner filter of ${meta.className} can't be switched off or given another person.`)
}

/**
 * The EntityManager of the app (orm.ts: entityManager): MikroORM's, with the person's user_id on every new row of
 * someone's data and the refusals at the top of this file. Its forks (requests, transactions, jobs) are of this class
 * too. (Its methods are set below on the prototype: MikroORM's are generic and overloaded, which an override in the
 * class body would have to repeat signature by signature.)
 */
export class OwnedEntityManager extends SqlEntityManager {}

type Method = (this: OwnedEntityManager, ...args: unknown[]) => unknown
const base = SqlEntityManager.prototype as unknown as Record<string, Method>

/** The metadata of an entity name (or of an entity, when it comes without data). */
function metaOf(em: EntityManager, entityName: unknown, data?: unknown): EntityMetadata | undefined {
  const name = data === undefined && Utils.isEntity(entityName) ? (entityName as object).constructor : entityName
  return em.getMetadata().find(name as EntityName)
}

/** For insert and upsert: (entity) or (name, data). The data, the person's, put back in its place. */
function ownedArgs(em: EntityManager, args: unknown[]) {
  const [entityOrName, data, ...rest] = args
  const meta = metaOf(em, entityOrName, data)
  if (!meta || !isOwned(meta)) return { meta: undefined, args }
  return data === undefined
    ? { meta, args: [owned(em, meta, entityOrName), undefined, ...rest], rows: [entityOrName as Data] }
    : { meta, args: [entityOrName, owned(em, meta, data), ...rest], rows: [owned(em, meta, data) as Data] }
}

/** For insertMany and upsertMany: (entities) or (name, rows). */
function ownedManyArgs(em: EntityManager, args: unknown[]) {
  const [entitiesOrName, data, ...rest] = args
  const given = (data ?? entitiesOrName) as Data[]
  const meta = data === undefined ? metaOf(em, given[0]) : metaOf(em, entitiesOrName)
  if (!meta || !isOwned(meta) || !given.length) return { meta: undefined, args }
  const rows = given.map((row) => owned(em, meta, row))
  return { meta, rows, args: data === undefined ? [rows, undefined, ...rest] : [entitiesOrName, rows, ...rest] }
}

const conflictFields = (options: unknown) => (options as { onConflictFields?: unknown } | undefined)?.onConflictFields

// (The ones that answer with a promise are async, so a refusal rejects it rather than throws where it is called.)
const methods: Record<string, Method> = {
  async applyFilters(...args) {
    const [entityName, , options] = args
    const meta = metaOf(this, entityName)
    if (meta && isOwned(meta)) checkFilterOptions(meta, options)
    return base.applyFilters.apply(this, args)
  },

  async insert(...args) {
    const { meta, rows, args: mine } = ownedArgs(this, args)
    if (meta) await checkReferences(this, meta, rows!)
    return base.insert.apply(this, mine)
  },

  async insertMany(...args) {
    const { meta, rows, args: mine } = ownedManyArgs(this, args)
    if (meta) await checkReferences(this, meta, rows!)
    return base.insertMany.apply(this, mine)
  },

  async upsert(...args) {
    const { meta, rows, args: mine } = ownedArgs(this, args)
    if (meta) {
      checkConflictTarget(meta, rows!, conflictFields(args[2]))
      await checkReferences(this, meta, rows!)
    }
    return base.upsert.apply(this, mine)
  },

  async upsertMany(...args) {
    const { meta, rows, args: mine } = ownedManyArgs(this, args)
    if (meta) {
      checkConflictTarget(meta, rows!, conflictFields(args[2]))
      await checkReferences(this, meta, rows!)
    }
    return base.upsertMany.apply(this, mine)
  },

  create(...args) {
    const [entityName, data, ...rest] = args
    const meta = metaOf(this, entityName)
    return base.create.apply(this, [entityName, meta && isOwned(meta) ? owned(this, meta, data) : data, ...rest])
  },

  async nativeUpdate(...args) {
    const [entityName, , data] = args
    const meta = metaOf(this, entityName)
    if (meta && isOwned(meta)) {
      checkOwner(meta, data as Data, userOf(this))
      await checkReferences(this, meta, [data as Data])
    }
    return base.nativeUpdate.apply(this, args) // the owner filter limits the condition to the person's rows
  },

  createQueryBuilder(...args) {
    const qb = base.createQueryBuilder.apply(this, args) as QueryBuilder<object>
    const meta = metaOf(this, args[0])
    if (meta && isOwned(meta)) guardQueryBuilder(this, meta, qb)
    return qb
  },
}
Object.assign(OwnedEntityManager.prototype, methods)

/**
 * The query builder of an owned entity: an insert's rows get the person's user_id; an update can't move rows to another
 * person; the ids of other rows either names are the person's (checkReferences, when it runs); an ON CONFLICT target
 * must include user_id; and select, count, update and delete apply the filters before they run (applyFilters, at most
 * once, whether the code called it or not). No truncate or insert from a query.
 */
function guardQueryBuilder(em: EntityManager, meta: EntityMetadata, qb: QueryBuilder<object>) {
  const builder = qb as unknown as Record<string, (...args: unknown[]) => unknown>
  const original = (name: string) => builder[name].bind(qb)
  const applyFilters = original('applyFilters')
  let filtered = false
  builder.applyFilters = async (options?: unknown) => {
    if (filtered || qb.type === QueryType.INSERT) return // an insert has no condition: its rows get the user_id
    checkFilterOptions(meta, options)
    filtered = true
    await applyFilters(options)
  }
  let written: Data[] = [] // the rows of an insert, the changes of an update: their references are checked when it runs
  const insert = original('insert')
  builder.insert = (data: unknown) => {
    const rows = Array.isArray(data) ? data.map((row) => owned(em, meta, row)) : owned(em, meta, data)
    written = Utils.asArray(rows) as Data[]
    return insert(rows)
  }
  const update = original('update')
  builder.update = (data: unknown) => {
    checkOwner(meta, data as Data, userOf(em))
    written = [data as Data]
    return update(data)
  }
  const onConflict = original('onConflict')
  builder.onConflict = (fields: unknown = []) => {
    const names = Utils.asArray(fields) as string[]
    if (names.length && !names.some((name) => meta.properties[name]?.fieldNames.includes('user_id')))
      throw new NotYours(`An ON CONFLICT of ${meta.className} needs userId among its fields.`)
    return onConflict(fields)
  }
  for (const refused of ['truncate', 'insertFrom'])
    builder[refused] = () => {
      throw new NotYours(`${refused} would reach every person's ${meta.className} rows.`)
    }
  for (const name of ['execute', 'getResult', 'getResultList', 'getSingleResult', 'getCount', 'getResultAndCount']) {
    const run = original(name)
    builder[name] = async (...args: unknown[]) => {
      await builder.applyFilters()
      await checkReferences(em, meta, written)
      return run(...args)
    }
  }
}

/**
 * Changes made by flushing loaded entities (em.create, persist, remove, a changed property): only the person's own.
 * (The app writes natively; this covers the unit of work too.)
 */
export class OwnerCheck implements EventSubscriber {
  async beforeCreate({ entity, em, meta }: EventArgs<Data>) {
    if (!isOwned(meta)) return
    const userId = userOf(em)
    checkOwner(meta, entity, userId)
    entity.userId ??= userId
    await checkReferences(em, meta, [entity])
  }

  async beforeUpdate({ entity, em, meta, changeSet }: EventArgs<Data>) {
    if (!isOwned(meta)) return
    const userId = userOf(em)
    if (entity.userId !== userId) throw new NotYours(`Another person's ${meta.className} can't be changed.`)
    checkOwner(meta, (changeSet?.payload ?? {}) as Data, userId)
    await checkReferences(em, meta, [(changeSet?.payload ?? {}) as Data])
  }

  beforeDelete({ entity, em, meta }: EventArgs<Data>) {
    if (isOwned(meta) && entity.userId !== userOf(em)) throw new NotYours(`Another person's ${meta.className} can't be deleted.`)
  }
}
