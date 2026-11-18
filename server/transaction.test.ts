import { DatabaseSync } from 'node:sqlite'
import { inTransaction } from './transaction.ts'

function setup() {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE t (name TEXT NOT NULL)')
  const add = (name: string) => db.prepare('INSERT INTO t (name) VALUES (?)').run(name)
  const names = () => db.prepare('SELECT name FROM t ORDER BY rowid').all().map((row) => row.name)
  return { db, add, names }
}

test('commits at the end of the outermost one only', () => {
  const { db, add, names } = setup()
  inTransaction(db, () => {
    add('outer')
    inTransaction(db, () => add('inner'))
    expect(db.isTransaction).toBe(true) // the inner one did not commit
  })
  expect(db.isTransaction).toBe(false)
  expect(names()).toEqual(['outer', 'inner'])
})

test('an inner failure that is not caught rolls back the outer work too', () => {
  const { db, add, names } = setup()
  expect(() =>
    inTransaction(db, () => {
      add('outer')
      inTransaction(db, () => {
        add('inner')
        throw new Error('inner failed')
      })
    }),
  ).toThrow('inner failed')
  expect(db.isTransaction).toBe(false)
  expect(names()).toEqual([])
})

test('an inner failure that is caught rolls back only the inner work', () => {
  const { db, add, names } = setup()
  inTransaction(db, () => {
    add('outer')
    try {
      inTransaction(db, () => {
        add('inner')
        db.exec('INSERT INTO t (name) VALUES (NULL)') // NOT NULL
      })
    } catch {
      // go on without it
    }
    add('after')
  })
  expect(names()).toEqual(['outer', 'after'])
})

test('an outer failure rolls back inner work that succeeded', () => {
  const { db, add, names } = setup()
  expect(() =>
    inTransaction(db, () => {
      inTransaction(db, () => add('inner'))
      throw new Error('outer failed')
    }),
  ).toThrow('outer failed')
  expect(names()).toEqual([])
  inTransaction(db, () => add('later')) // and the next one starts cleanly
  expect(names()).toEqual(['later'])
})
