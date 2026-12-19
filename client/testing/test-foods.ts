import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { foodCountry } from '../../server/food-data/countries.ts'
import { importFoods } from '../../server/food-data/import.ts'

const fixtures = join(import.meta.dirname, '..', '..', 'server', 'food-data', 'fixtures')

/**
 * A foods.db from the samples (server/food-data/fixtures), for startTestApi({ dbPath }): for Germany BLS and OFF; for
 * another country (e.g. 'GB') the OFF products sold there only, plus the USDA sample where USDA is the generic source,
 * as the import does.
 */
export async function buildTestFoodsDb(countryCode = 'DE') {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'foods-')), 'foods.db')
  const country = foodCountry(countryCode)
  const bls = country.generic === 'bls' ? join(fixtures, 'bls-sample.zip') : undefined
  const usda = country.generic === 'usda' ? join(fixtures, 'usda-sample.zip') : undefined
  const minRows = { bls: 1, usda: 1, off: 0 } // the OFF sample has no product sold in the US
  await importFoods({ out: dbPath, country, bls, usda, off: join(fixtures, 'off-sample.csv.gz'), minRows, log: () => {} })
  return dbPath
}
