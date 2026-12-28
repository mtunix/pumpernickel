// What a fill writes through its own way of binding (sqlite.ts) is what was given, as on node:sqlite.
import { DatabaseSync } from 'node:sqlite'
import { loadSqlite } from '../wasm-sqlite.ts'
import { foodsDatabase } from './sqlite.ts'

test('texts of any length, numbers and nothing are written as given, one row after the other', async () => {
  const sqlite3 = await loadSqlite()
  const rows = [
    ['Müsli „Bio“ 🥣', 379, 0.5, null],
    ['', -1, 1e-7, 'x'],
    ['ä'.repeat(40_000), 0, null, 'after a long one'], // (more than there is room for at once)
    ['short again', 252_325, 13.15, '日本'],
  ]
  const [wasm, node] = [foodsDatabase(sqlite3, new sqlite3.oo1.DB(':memory:')), new DatabaseSync(':memory:')].map((db) => {
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT UNIQUE, n INTEGER, x REAL, other TEXT)')
    const insert = db.prepare('INSERT OR IGNORE INTO t (name, n, x, other) VALUES (?, ?, ?, ?)')
    const changes = [...rows, rows[0]].map((row) => Number(insert.run(...row).changes))
    return {
      changes,
      all: db.prepare('SELECT *, typeof(n) AS type FROM t').all(),
      named: db.prepare('SELECT name FROM t WHERE n > $least AND other = $other').all({ least: 5, other: '日本' }),
      one: db.prepare('SELECT x FROM t WHERE name = ?').get('short again'),
      none: db.prepare('SELECT x FROM t WHERE name = ?').get('nothing'),
    }
  })
  expect(wasm.changes).toEqual([1, 1, 1, 1, 0])
  expect(wasm).toEqual(JSON.parse(JSON.stringify(node)))
})
