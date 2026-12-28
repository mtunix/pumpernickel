// What the app says about the food data (foods.db): its country and what it holds, on More → Data, in the food search and
// in the setup's food step.
import { formatMomentDate } from '../common/dates.ts'
import { standalone } from '../common/standalone.ts'
import { formatCount } from '../common/units.ts'
import type { FoodCountryInfo, FoodStatus } from '../diary/diary-types.ts'
import { getLocale, getT } from '../i18n/index.ts'
import { languageOf } from '../../shared/locale.ts'

/** "the United Kingdom" → "United Kingdom", for the list. */
const listName = (name: string) => name.replace(/^the /, '')

const regionNames = new Map<string, Intl.DisplayNames>()

/**
 * A food country's name in the language shown. English: the server's name (server/food-data/countries.ts), which reads
 * after "for" ("the United Kingdom"). Other languages: Intl's name for the ISO code ("Frankreich"), in a sentence
 * with the article it needs ("die Schweiz", from the texts). list: for the picker, without an article, capitalised.
 */
export function countryName(country: { code: string; name: string }, list = false) {
  const locale = getLocale()
  if (languageOf(locale) === 'en') {
    const name = list ? listName(country.name) : country.name
    return list ? name.charAt(0).toUpperCase() + name.slice(1) : name
  }
  let names = regionNames.get(locale)
  if (!names) {
    names = new Intl.DisplayNames(locale, { type: 'region', fallback: 'none' })
    regionNames.set(locale, names)
  }
  const plain = names.of(country.code) ?? country.name
  return list ? plain : (getT().data.foodDatabase.countryInSentence(country.code) ?? plain)
}

/** When foods.db was built for another country than the food country, it isn't used: what to do. */
export function mismatchText(country?: FoodCountryInfo, database?: FoodCountryInfo | null) {
  if (!country || !database || database.code === country.code) return null
  if (standalone) return getT().standalone.foods.genericComing // (packs.ts there sees to it by itself)
  return getT().data.foodDatabase.mismatch(countryName(database), countryName(country))
}

/** The food data in plain words: not there yet (and what works meanwhile), or how many foods it holds and from when. */
export function foodDataText(status: Omit<FoodStatus, 'country' | 'databaseCountry'>) {
  const t = getT().setup.foodData
  if (status.databaseMissing) return standalone ? getT().standalone.foods.missing : t.missing
  const foods = formatCount((status.bls?.rows ?? 0) + (status.usda?.rows ?? 0) + (status.off?.rows ?? 0))
  return t.there(foods, status.importedAt ? formatMomentDate(status.importedAt, 'short') : undefined)
}
