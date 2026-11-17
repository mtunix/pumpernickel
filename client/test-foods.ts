import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { importFoods } from '../server/foods/import.ts'

const fixtures = join(import.meta.dirname, '..', 'server', 'foods', 'fixtures')

/** A foods.db from the BLS and OFF samples (server/foods/fixtures), for startTestApi({ dbPath }). */
export async function buildTestFoodsDb() {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'foods-')), 'foods.db')
  const options = { bls: join(fixtures, 'bls-sample.zip'), off: join(fixtures, 'off-sample.csv.gz') }
  await importFoods({ out: dbPath, ...options, minRows: { bls: 1, off: 1 }, log: () => {} })
  return dbPath
}
