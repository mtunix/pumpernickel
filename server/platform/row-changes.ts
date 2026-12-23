// What changed between two counts of a database's rows (row-counts.ts counts them): the tables whose number of rows
// differs, and a line for each. Pure: what compares counts it got from elsewhere (a deploy's, over ssh) loads no
// node:sqlite.

/** Each table's number of rows, by the table's name (sorted). */
export type RowCounts = Record<string, number>

/** A table whose number of rows differs: null before for a new table, null after for one that is gone. */
export type Change = { table: string; before: number | null; after: number | null }

/**
 * The tables whose number of rows differs between before and after, by name; lost: those of them with fewer rows
 * after, a table that is gone with rows in it too. A new table, and one gone that was empty, lose nothing.
 */
export function compareRowCounts(before: RowCounts, after: RowCounts): { changed: Change[]; lost: Change[] } {
  const tables = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
  const changed = tables
    .map((table) => ({ table, before: before[table] ?? null, after: after[table] ?? null }))
    .filter((change) => change.before !== change.after)
  return { changed, lost: changed.filter(isFewer) }
}

const isFewer = ({ before, after }: Change) => before !== null && before > (after ?? 0)

/** A line for a table whose number of rows changed (compareRowCounts), "(fewer)" at the end of one with fewer. */
export function describeChange(change: Change) {
  const fewer = isFewer(change) ? ' (fewer)' : ''
  if (change.before === null) return `${change.table}: a new table, ${change.after} ${change.after === 1 ? 'row' : 'rows'}`
  if (change.after === null) return `${change.table}: ${change.before} → the table is gone${fewer}`
  return `${change.table}: ${change.before} → ${change.after}${fewer}`
}
