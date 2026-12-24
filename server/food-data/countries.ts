// The food country (FOOD_COUNTRY, an ISO 3166-1 alpha-2 code): which Open Food Facts products foods.db holds and
// which generic food database, if any, comes with them (see docs/reference/food-data.md, "Food data").

/**
 * Where a country's generic foods (raw and cooked foods without a brand) come from: BLS 4.0 (German names) for
 * Germany, USDA FoodData Central (English names) for the English-speaking countries. Another source would be a reader
 * like bls.ts or usda.ts plus its case in import.ts.
 */
export type GenericSource = 'bls' | 'usda'

export type FoodCountry = {
  code: string // ISO 3166-1 alpha-2, upper case
  tag: string // Open Food Facts countries tag (taxonomies/countries.txt): "en:" + the English name, hyphenated
  name: string // English, reads after "in": "Products in the United Kingdom"
  languages: string[] // OFF language codes, most used first: product names in these are preferred
  generic?: GenericSource
}

// Countries with a fair amount of Open Food Facts data: the EU, the rest of western Europe and a few big markets.
// Tags and language codes as in OFF's taxonomies; minor languages (Luxembourgish, Irish, Basque, …) are left out.
// USDA's foods are American, but in English and far better than no generic foods: also for the UK, Ireland, Canada,
// Australia and New Zealand.
const countries: FoodCountry[] = [
  { code: 'AT', tag: 'en:austria', name: 'Austria', languages: ['de'] },
  { code: 'AU', tag: 'en:australia', name: 'Australia', languages: ['en'], generic: 'usda' },
  { code: 'BE', tag: 'en:belgium', name: 'Belgium', languages: ['fr', 'nl'] },
  { code: 'BG', tag: 'en:bulgaria', name: 'Bulgaria', languages: ['bg'] },
  { code: 'BR', tag: 'en:brazil', name: 'Brazil', languages: ['pt'] },
  { code: 'CA', tag: 'en:canada', name: 'Canada', languages: ['en', 'fr'], generic: 'usda' },
  { code: 'CH', tag: 'en:switzerland', name: 'Switzerland', languages: ['de', 'fr', 'it'] },
  { code: 'CY', tag: 'en:cyprus', name: 'Cyprus', languages: ['el'] },
  { code: 'CZ', tag: 'en:czech-republic', name: 'the Czech Republic', languages: ['cs'] },
  { code: 'DE', tag: 'en:germany', name: 'Germany', languages: ['de'], generic: 'bls' },
  { code: 'DK', tag: 'en:denmark', name: 'Denmark', languages: ['da'] },
  { code: 'EE', tag: 'en:estonia', name: 'Estonia', languages: ['et'] },
  { code: 'ES', tag: 'en:spain', name: 'Spain', languages: ['es'] },
  { code: 'FI', tag: 'en:finland', name: 'Finland', languages: ['fi', 'sv'] },
  { code: 'FR', tag: 'en:france', name: 'France', languages: ['fr'] },
  { code: 'GB', tag: 'en:united-kingdom', name: 'the United Kingdom', languages: ['en'], generic: 'usda' },
  { code: 'GR', tag: 'en:greece', name: 'Greece', languages: ['el'] },
  { code: 'HR', tag: 'en:croatia', name: 'Croatia', languages: ['hr'] },
  { code: 'HU', tag: 'en:hungary', name: 'Hungary', languages: ['hu'] },
  { code: 'IE', tag: 'en:ireland', name: 'Ireland', languages: ['en'], generic: 'usda' },
  { code: 'IN', tag: 'en:india', name: 'India', languages: ['en', 'hi'] },
  { code: 'IT', tag: 'en:italy', name: 'Italy', languages: ['it'] },
  { code: 'JP', tag: 'en:japan', name: 'Japan', languages: ['ja'] },
  { code: 'LT', tag: 'en:lithuania', name: 'Lithuania', languages: ['lt'] },
  { code: 'LU', tag: 'en:luxembourg', name: 'Luxembourg', languages: ['fr', 'de'] },
  { code: 'LV', tag: 'en:latvia', name: 'Latvia', languages: ['lv'] },
  { code: 'MT', tag: 'en:malta', name: 'Malta', languages: ['en', 'mt'] },
  { code: 'MX', tag: 'en:mexico', name: 'Mexico', languages: ['es'] },
  { code: 'NL', tag: 'en:netherlands', name: 'the Netherlands', languages: ['nl'] },
  { code: 'NO', tag: 'en:norway', name: 'Norway', languages: ['nb'] }, // OFF uses Bokmål's code
  { code: 'NZ', tag: 'en:new-zealand', name: 'New Zealand', languages: ['en'], generic: 'usda' },
  { code: 'PL', tag: 'en:poland', name: 'Poland', languages: ['pl'] },
  { code: 'PT', tag: 'en:portugal', name: 'Portugal', languages: ['pt'] },
  { code: 'RO', tag: 'en:romania', name: 'Romania', languages: ['ro'] },
  { code: 'SE', tag: 'en:sweden', name: 'Sweden', languages: ['sv'] },
  { code: 'SI', tag: 'en:slovenia', name: 'Slovenia', languages: ['sl'] },
  { code: 'SK', tag: 'en:slovakia', name: 'Slovakia', languages: ['sk'] },
  { code: 'US', tag: 'en:united-states', name: 'the United States', languages: ['en'], generic: 'usda' },
]

export const foodCountries: readonly FoodCountry[] = countries

// The app started out with German data: an unset FOOD_COUNTRY, and a foods.db that doesn't say, mean Germany.
export const defaultFoodCountry = 'DE'

/** The country for an ISO code in any case; unset or empty → Germany. Throws for a code not in the table. */
export function foodCountry(code: string | undefined = defaultFoodCountry): FoodCountry {
  const wanted = code.trim().toUpperCase() || defaultFoodCountry
  const country = countries.find((entry) => entry.code === wanted)
  if (!country) {
    throw new Error(`Unknown food country "${code}". Supported: ${countries.map((entry) => entry.code).join(', ')}`)
  }
  return country
}

/** The English name of a country code, or the code itself when it isn't in the table. */
export function countryNameOf(code: string) {
  return countries.find((entry) => entry.code === code.toUpperCase())?.name ?? code
}
