/** Per 100 g or 100 ml (see unit). null = not known (BLS and USDA have gaps, many OFF products lack fibre etc.). */
export type Nutrients = {
  kcal: number | null
  protein: number | null
  carbs: number | null
  sugar: number | null
  fat: number | null
  saturatedFat: number | null
  fibre: number | null
  salt: number | null
}

export type Unit = 'g' | 'ml'

/** Where a reference food comes from: BLS 4.0 (Germany), USDA FoodData Central (English-speaking countries), OFF. */
export type RefSource = 'bls' | 'usda' | 'off'

/** A reference food as the importers (and the live OFF lookups) produce it. */
export type RefFood = {
  source: RefSource
  refId: string // BLS code, FDC id or OFF barcode
  name: string
  brand: string | null
  unit: Unit
  nutrients: Nutrients
  alcohol: number | null // g per 100, only used for the kcal check
  quantity: string | null // package size as printed, e.g. "500 g"
  packageAmount: number | null // package size in unit
  servingName: string | null // e.g. "1 Riegel (25 g)"
  servingAmount: number | null // in unit
  portions?: Portion[] // household measures ("1 cup, chopped" = 128 g; USDA), before the serving and package
  popularity: number | null // OFF unique scans
  countries: string[] // English names, e.g. "Germany"
  nutriscore: string | null // a–e
}

export type Portion = { name: string; amount: number } // amount in the food's unit

/** What the food API returns for every food. */
export type FoodItem = {
  id: string // "bls:<code>", "usda:<fdc id>" or "off:<barcode>"; stable across imports
  source: string // 'bls' | 'usda' | 'off' | 'off-live' here; the diary adds its own sources for the "yours" group
  name: string
  brand: string | null
  barcodes: string[]
  unit: Unit
  nutrients: Nutrients
  portions: Portion[]
  quantity: string | null
  nutriscore: string | null
  countries: string[]
  popularity: number | null
  alcohol: number | null // g per 100, only used for the kcal check
  kcalMismatch: boolean
  refId?: string // set by the diary on its copies of reference foods (see server/food-data/foods.routes.ts)
}

export const nutrientKeys = ['kcal', 'protein', 'carbs', 'sugar', 'fat', 'saturatedFat', 'fibre', 'salt'] as const

/** The nutrients of a row (a food, an entry); a missing one is not known. */
export function nutrientsOf(row: { [key in keyof Nutrients]?: number | null }): Nutrients {
  return Object.fromEntries(nutrientKeys.map((key) => [key, row[key] ?? null])) as Nutrients
}

export function round(value: number, digits = 2) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/**
 * True when kcal and the energy from the macros (4 protein, 4 carbs, 9 fat, plus 2 fibre and 7 alcohol as on EU
 * labels) differ by more than 15 % and more than 10 kcal (so a cucumber's rounding doesn't count).
 */
export function kcalMismatch(nutrients: Nutrients, alcohol: number | null) {
  const { kcal, protein, carbs, fat, fibre } = nutrients
  if (kcal === null || protein === null || carbs === null || fat === null) return false
  const expected = 4 * protein + 4 * carbs + 9 * fat + 2 * (fibre ?? 0) + 7 * (alcohol ?? 0)
  const difference = Math.abs(kcal - expected)
  return difference > 10 && difference > 0.15 * Math.max(kcal, expected)
}

export function portionsOf(food: Pick<RefFood, 'servingName' | 'servingAmount' | 'packageAmount' | 'portions'>) {
  const portions: Portion[] = [...(food.portions ?? [])]
  if (food.servingAmount) portions.push({ name: food.servingName || 'Serving', amount: food.servingAmount })
  if (food.packageAmount && food.packageAmount !== food.servingAmount) {
    portions.push({ name: 'Package', amount: food.packageAmount })
  }
  return portions
}

export function itemFromRef(food: RefFood, source: string = food.source): FoodItem {
  return {
    id: `${food.source}:${food.refId}`,
    source,
    name: food.name,
    brand: food.brand,
    barcodes: food.source === 'off' ? [food.refId] : [],
    unit: food.unit,
    nutrients: food.nutrients,
    portions: portionsOf(food),
    quantity: food.quantity,
    nutriscore: food.nutriscore,
    countries: food.countries,
    popularity: food.popularity,
    alcohol: food.alcohol,
    kcalMismatch: kcalMismatch(food.nutrients, food.alcohol),
  }
}
