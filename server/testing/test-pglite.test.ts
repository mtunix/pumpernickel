import type { PGlite } from '@electric-sql/pglite'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Orm } from '../platform/orm.ts'
import { migratedPglite } from './test-pglite.ts'

// PGlite starts twice: seconds each, more on a Raspberry Pi.
vi.setConfig({ testTimeout: 120_000 })

function cacheDir() {
  const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-pglite-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

async function using(orm: Orm) {
  onTestFinished(() => orm.close())
  return orm
}

const pgliteOf = async (orm: Orm) => (await (orm.em.getConnection() as unknown as { getNativeClient(): Promise<PGlite> }).getNativeClient())!

// One test: making a PGlite from scratch is the slow part (~2.5 s), and the second start needs the copy the first saves.
test('with no copy saved, PGlite is made by the migrations and a copy saved in place of older ones; the next starts from the copy', async () => {
  const dir = cacheDir()
  writeFileSync(join(dir, 'pglite-0000000000000000.tar'), 'old') // a copy for other migrations
  const first = await using(await migratedPglite(dir))
  expect(await first.migrator.getPending()).toEqual([])
  expect((await first.migrator.getExecuted()).length).toBeGreaterThan(0)
  const saved = readdirSync(dir)
  expect(saved).toHaveLength(1)
  expect(saved[0]).toMatch(/^pglite-[0-9a-f]+\.tar$/)
  expect(saved[0]).not.toBe('pglite-0000000000000000.tar')

  // The saved copy, with a table of its own in it: only a PGlite started from the copy has it.
  const pglite = await pgliteOf(first)
  await pglite.exec('create table from_the_copy (x int); insert into from_the_copy values (7)')
  writeFileSync(join(dir, saved[0]), Buffer.from(await (await pglite.dumpDataDir('none')).arrayBuffer()))
  const second = await using(await migratedPglite(dir))
  expect(await second.em.getConnection().execute('select x from from_the_copy')).toEqual([{ x: 7 }])
  expect(await second.migrator.getPending()).toEqual([])
})
