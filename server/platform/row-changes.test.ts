// What changed between two counts of a database's rows (row-changes.ts): what the dry run and the deploy report.
import { compareRowCounts, describeChange } from './row-changes.ts'

test('compareRowCounts: the tables whose count changed, by name, and those with fewer rows (a table gone with its rows too)', () => {
  const before = { plans: 2, weights: 5, old: 3, old_empty: 0, sets: 9 }
  const after = { plans: 3, weights: 4, kept_apart: 0, sets: 9 }
  expect(compareRowCounts(before, after)).toEqual({
    changed: [
      { table: 'kept_apart', before: null, after: 0 },
      { table: 'old', before: 3, after: null },
      { table: 'old_empty', before: 0, after: null },
      { table: 'plans', before: 2, after: 3 },
      { table: 'weights', before: 5, after: 4 },
    ],
    lost: [
      { table: 'old', before: 3, after: null },
      { table: 'weights', before: 5, after: 4 },
    ],
  })
  expect(compareRowCounts({ sets: 9 }, { sets: 9 })).toEqual({ changed: [], lost: [] })
})

test('describeChange: a line for a table whose count changed', () => {
  expect(describeChange({ table: 'plans', before: 2, after: 3 })).toBe('plans: 2 → 3')
  expect(describeChange({ table: 'weights', before: 5, after: 4 })).toBe('weights: 5 → 4 (fewer)')
  expect(describeChange({ table: 'kept_apart', before: null, after: 0 })).toBe('kept_apart: a new table, 0 rows')
  expect(describeChange({ table: 'old', before: 3, after: null })).toBe('old: 3 → the table is gone (fewer)')
  expect(describeChange({ table: 'old_empty', before: 0, after: null })).toBe('old_empty: 0 → the table is gone')
})
