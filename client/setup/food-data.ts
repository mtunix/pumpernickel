// What the app says about the food data (foods.db) while it isn't there: the food search and the setup's food step.
import { formatMomentDate } from '../common/dates.ts'
import { getT } from '../i18n/index.ts'
import { formatCount } from '../common/units.ts'
import type { FoodsStatus } from './setup-types.ts'

/** The food data in plain words: not there yet (and what works meanwhile), or how many foods it holds and from when. */
export function foodDataText(status: FoodsStatus) {
  const t = getT().setup.foodData
  if (status.databaseMissing) return t.missing
  const foods = formatCount(status.bls.rows + (status.usda?.rows ?? 0) + status.off.rows)
  return t.there(foods, status.importedAt ? formatMomentDate(status.importedAt, 'short') : undefined)
}
