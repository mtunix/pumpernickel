import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { foodCountry } from '../server/foods/countries.ts'
import { importFoods } from '../server/foods/import.ts'

const fixtures = join(import.meta.dirname, '..', 'server', 'foods', 'fixtures')

/**
 * A foods.db from the BLS and OFF samples (server/foods/fixtures), for startTestApi({ dbPath }). For another country
 * than Germany (e.g. 'GB'): the OFF products sold there only, as the import does.
 */
export async function buildTestFoodsDb(countryCode = 'DE') {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'foods-')), 'foods.db')
  const country = foodCountry(countryCode)
  const bls = country.generic === 'bls' ? join(fixtures, 'bls-sample.zip') : undefined
  await importFoods({ out: dbPath, country, bls, off: join(fixtures, 'off-sample.csv.gz'), minRows: { bls: 1, off: 1 }, log: () => {} })
  return dbPath
}
