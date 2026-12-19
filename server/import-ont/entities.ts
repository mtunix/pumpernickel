// The ONT import's table: the rows an import created, by their key in the source. import.ts reads and writes it;
// importTables puts it in the export (export.ts).
import { defineEntity, p } from '@mikro-orm/core'
import { owner } from '../platform/owner.ts'

/** Rows created by an import, by the key they had in the source, so importing the same file again skips them. */
export const ImportedItem = defineEntity({
  name: 'ImportedItem',
  tableName: 'imported_items',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    source: p.text().primary(), // 'ont' (OpenNutriTracker)
    kind: p.text().primary(), // 'intake', 'activity', 'food' or 'weight'
    // The source's id (intake/activity id; custom:<code or name>, recipe:<id> for foods; the date for weights).
    key: p.text().primary(),
    // The row it made: diary_entries.id, activities.id or foods.id; NULL for a weigh-in, whose key is its date.
    rowId: p.integer().nullable(),
    importedAt: p.text(), // ISO timestamp
  },
  checks: [{ name: 'imported_items_kind_check', expression: "kind IN ('intake', 'activity', 'food', 'weight')" }],
})

export const importTables = ['imported_items']
