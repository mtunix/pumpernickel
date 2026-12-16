// What the app says about the food data (foods.db) while it isn't there: the food search and the setup's food step.
import { formatMomentDate } from '../dates.ts'
import { formatCount } from '../units.ts'
import type { FoodsStatus } from './setup-types.ts'

/** The food data in plain words: not there yet (and what works meanwhile), or how many foods it holds and from when. */
export function foodDataText(status: FoodsStatus) {
  if (status.databaseMissing)
    return 'No food data yet: generic foods and products come with the food import (about 10 minutes, More → Data → Food database). Until then your own foods, barcodes (looked up online) and quick add work.'
  const foods = formatCount(status.bls.rows + (status.usda?.rows ?? 0) + status.off.rows)
  const when = status.importedAt ? `, imported ${formatMomentDate(status.importedAt, 'short')}` : ''
  return `The food data is there: ${foods} foods and products${when}.`
}
