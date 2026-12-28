import { round, type RefFood, type Unit } from '../../shared/food-data/item.ts'

function text(value: unknown) {
  const string = Array.isArray(value) ? value.join(', ') : String(value ?? '')
  return string.trim() || null
}

function number(value: unknown) {
  if (value === undefined || value === null || value === '') return null
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

/** A nutrient in g per 100: kept when it is plausible (0–100). */
function grams(value: unknown) {
  const parsed = number(value)
  return parsed !== null && parsed >= 0 && parsed <= 100 ? round(parsed) : null
}

function amount(value: unknown, max: number) {
  const parsed = number(value)
  return parsed !== null && parsed > 0 && parsed <= max ? round(parsed) : null
}

/**
 * "500 g" → g, "1,5 l", "250ml" or "1 Liter" → ml; null when the text names no unit. A unit ends where no letter
 * follows, of any alphabet (\b knows only a–z: the l of "1 Löffel" would be litres).
 */
export function unitOf(value: unknown): Unit | null {
  const match = String(value ?? '')
    .toLowerCase()
    .match(/(?:^|[\d\s(])(kg|mg|g|ml|cl|dl|l|litern?|liters|litres?)(?![\p{L}\p{N}])/u)
  return match ? (match[1].endsWith('g') ? 'g' : 'ml') : null
}

/** "en:czech-republic" → "Czech Republic"; tags in other languages are left out. */
export function countryName(tag: string) {
  if (!tag.startsWith('en:')) return null
  return tag
    .slice(3)
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/** The first of these fields that has text. */
function firstText(product: Record<string, unknown>, fields: string[]) {
  for (const field of fields) {
    const value = text(product[field])
    if (value) return value
  }
  return null
}

/**
 * An Open Food Facts product (a CSV row or an API product, same field names) as a reference food.
 * The name prefers the food country's languages (product_name_fr, … as the API offers them, in the order of
 * `languages`); the CSV only has product_name, the name in the product's main language, which for products sold
 * in a country is mostly its language.
 * Returns null without a usable barcode; kcal is null when the product has no energy value.
 */
export function offToRef(product: Record<string, unknown>, countries: string[], languages: string[] = []): RefFood | null {
  const code = String(product.code ?? '').trim()
  if (!/^\d{4,14}$/.test(code)) return null
  const kj = number(product['energy-kj_100g']) ?? number(product['energy_100g'])
  const energy = number(product['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184)
  const kcal = energy !== null && energy >= 0 && energy <= 1000 ? round(energy, 1) : null
  const brand = Array.isArray(product.brands) ? text(product.brands[0]) : text(String(product.brands ?? '').split(',')[0])
  const quantity = text(product.quantity)
  const salt = grams(product.salt_100g)
  const sodium = grams(product.sodium_100g)
  const alcoholVolume = number(product.alcohol_100g) // % vol
  const nutriscore = String(product.nutriscore_grade ?? '')
  return {
    source: 'off',
    refId: code,
    name:
      firstText(product, [
        ...languages.map((lang) => `product_name_${lang}`),
        'product_name',
        ...languages.map((lang) => `generic_name_${lang}`),
        'generic_name',
        'abbreviated_product_name',
      ]) ??
      brand ??
      code,
    brand,
    unit: unitOf(quantity) ?? unitOf(product.product_quantity_unit) ?? unitOf(product.serving_size) ?? 'g',
    nutrients: {
      kcal,
      protein: grams(product.proteins_100g),
      carbs: grams(product.carbohydrates_100g),
      sugar: grams(product.sugars_100g),
      fat: grams(product.fat_100g),
      saturatedFat: grams(product['saturated-fat_100g']),
      fibre: grams(product.fiber_100g),
      salt: salt ?? (sodium === null ? null : round(sodium * 2.5)),
    },
    alcohol: alcoholVolume && alcoholVolume > 0 && alcoholVolume <= 100 ? round(alcoholVolume * 0.789) : null,
    quantity,
    packageAmount: amount(product.product_quantity, 20000),
    servingName: text(product.serving_size),
    servingAmount: amount(product.serving_quantity, 5000),
    popularity: number(product.unique_scans_n),
    countries,
    nutriscore: /^[a-e]$/.test(nutriscore) ? nutriscore : null,
  }
}
