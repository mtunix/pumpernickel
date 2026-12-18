// GET /api/export.json: the person's data, every table of it (but the idempotency keys), its rows as they are stored,
// for keeping a copy and for looking into. The shape is what it has always been: per table its rows, with the columns
// in the table's order and named as the columns are (food_id, not foodId), the values as stored (flags 0/1, JSON as
// text). Not in it: user_id (all rows are the person's), the users and the instance's settings (not the person's).
import type { Express } from 'express'
import { raw, type EntityMetadata } from '@mikro-orm/core'
import { SqlitePlatform, type SqlEntityManager } from '@mikro-orm/sql'
import { comboTables } from './diary/combos.ts'
import { diaryTables } from './diary/diary.ts'
import { recipeTables } from './diary/recipes.ts'
import { importTables } from './import-ont/import.ts'
import { reminderTables } from './reminders.ts'
import { requestEm } from './platform/request-em.ts'
import { settingsTables } from './settings/index.ts'
import { supplementTables } from './supplements.ts'
import { logTables } from './training/log.ts'
import { planTables } from './training/plan.ts'
import { recordTables } from './training/records.ts'
import { settingTables } from './training/setting.ts'
import { waistTables } from './waist.ts'

/**
 * Tables listed in the export under another name: the person's settings as app_settings, the table they were in
 * before the settings were split into the person's and the instance's (so an export stays as it was).
 */
const exportedAs: Record<string, string> = { user_settings: 'app_settings' }

/** The tables of the export, in its order (by their names in it: exportedAs). */
export const exportTables = [
  ...planTables,
  ...logTables,
  ...recordTables,
  ...settingTables,
  'profile',
  'weights',
  'activities',
  'training_minutes',
  ...diaryTables,
  ...recipeTables,
  ...comboTables,
  ...waistTables,
  ...reminderTables,
  ...supplementTables,
  ...settingsTables,
  ...importTables, // keeps a re-import after a restore from adding everything again
].map((table) => exportedAs[table] ?? table)

/**
 * Columns added since the export got its shape, left out so it stays as it was: user_id, the person's (every row of
 * an export is theirs); food_barcodes.barcode_key is only the
 * barcode without its leading zeros (diary/your-foods.ts); food_barcodes.position is the order of a food's barcodes,
 * which the export's own order of them shows (see rowOrder).
 */
const leftOut: Record<string, string[]> = { food_barcodes: ['barcode_key', 'position'] }

/** A table's columns, in the order of the table (the entity's properties are in that order: orm.test.ts checks it). */
export function exportColumns(meta: EntityMetadata) {
  const columns = meta.props.filter((prop) => prop.persist !== false && prop.fieldNames?.length).flatMap((prop) => prop.fieldNames)
  return columns.filter((column) => column !== 'user_id' && !leftOut[meta.tableName]?.includes(column))
}

/**
 * The order of a table's rows. A table with an id: by id. SQLite: any other in rowid order, the order the rows were
 * written in (a row written again by delete and insert at the end), which is how the export listed them before it
 * named an order; so a file's export stays the same. Postgres has no rowid: by the primary key, and a food's barcodes
 * by food and their order (food_barcodes.position).
 */
function rowOrder(meta: EntityMetadata, sqlite: boolean) {
  const keys = meta.getPrimaryProps().flatMap((prop) => prop.fieldNames)
  if (keys.length === 1 && keys[0] === 'id') return keys
  if (sqlite) return ['rowid']
  if (meta.tableName === 'food_barcodes') return ['food_id', 'position', 'barcode']
  return keys
}

/** Every table of exportTables, its rows as plain objects (column → value as stored). */
export async function exportData(em: SqlEntityManager) {
  const platform = em.getPlatform()
  const sqlite = platform instanceof SqlitePlatform
  const metas = [...em.getMetadata().getAll().values()]
  const data: Record<string, unknown[]> = {}
  for (const table of exportTables) {
    const meta = metas.find((candidate) => (exportedAs[candidate.tableName] ?? candidate.tableName) === table)!
    // Columns by their names, values unconverted (execute's mapResults false): the rows as the table holds them.
    // (raw: the query builder would take property names; these are the columns themselves.)
    const quote = (name: string) => raw(name === 'rowid' ? name : platform.quoteIdentifier(name))
    const qb = em
      .createQueryBuilder(meta.class)
      .select(exportColumns(meta).map(quote) as never)
      .orderBy(rowOrder(meta, sqlite).map((column) => ({ [quote(column)]: 'asc' })) as never)
    await qb.applyFilters()
    data[table] = await qb.execute('all', false)
  }
  return data
}

export function registerExportRoutes(app: Express) {
  app.get('/api/export.json', async (_req, res) => {
    const data = await exportData(requestEm() as SqlEntityManager)
    res.attachment(`training-${new Date().toISOString().slice(0, 10)}.json`).send(JSON.stringify(data, null, 2))
  })
}
