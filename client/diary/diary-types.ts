// Shapes of the food and diary API's JSON (shared/food-data/item.ts, server/diary/*.ts).
import type { MealKey } from '../../shared/diary/meals.ts'
import { nutrientKeys } from '../../shared/food-data/item.ts'

/** Per 100 g/ml for a food, or for the eaten amount in an entry. null = not known. */
export type FoodNutrients = {
  kcal: number | null
  protein: number | null
  carbs: number | null
  sugar: number | null
  fat: number | null
  saturatedFat: number | null
  fibre: number | null
  salt: number | null
}

export { nutrientKeys }
export type NutrientKey = (typeof nutrientKeys)[number]

export type Unit = 'g' | 'ml'
export type Portion = { name: string; amount: number } // amount in the food's unit

/** Every food the search returns: "food:<id>" (yours), "bls:<code>", "usda:<fdc id>", "off:<barcode>". */
export type FoodItem = {
  id: string
  source: string // own | copy | recipe | bls | usda | off | off-live
  name: string
  brand: string | null
  barcodes: string[]
  unit: Unit
  nutrients: FoodNutrients
  portions: Portion[]
  quantity: string | null
  nutriscore: string | null
  countries: string[]
  popularity: number | null
  kcalMismatch: boolean
  refId?: string
}

export type YourFood = FoodItem & {
  foodId: number
  kind: 'own' | 'copy' | 'recipe'
  favourite: boolean
  archived: boolean
  uses: number // diary entries
  usedIn: number // recipes and combos it is part of
  lastUsed: string | null
  last: { amount: number; portionName: string | null; portionCount: number | null } | null
}

export const isYourFood = (food: FoodItem): food is YourFood => food.id.startsWith('food:')

/**
 * The food country (FOOD_COUNTRY on the server); generic: its generic food source, 'bls' for Germany, 'usda' for the
 * English-speaking countries, null elsewhere.
 */
export type FoodCountryInfo = { code: string; name: string; generic?: 'bls' | 'usda' | null }
// products: OFF products sold in the food country. In generic and products your copy of a food stands in its place when
// yours doesn't list it. offline: answered on the phone from your saved foods
// (client/offline/local-data.ts), generic and products empty and no country. databaseCountry: the country foods.db
// was built for (null without one); when it isn't the food country, foods.db isn't used.
export type FoodSearch = {
  yours: YourFood[]
  generic: FoodItem[]
  products: FoodItem[]
  databaseMissing: boolean
  offline?: boolean
  country?: FoodCountryInfo
  databaseCountry?: FoodCountryInfo | null
}
/** GET/PUT /api/foods/country: the food country in force, where it comes from, and the ones to pick from. */
export type FoodCountrySetting = FoodCountryInfo & {
  from: 'stored' | 'env' | 'default'
  countries: { code: string; name: string }[]
}
/** GET /api/foods/status: the food country and how foods.db was built (no import data without a file). */
export type FoodStatus = {
  databaseMissing: boolean
  country: FoodCountryInfo
  databaseCountry: FoodCountryInfo | null
  importedAt?: string | null
  bls?: { version: string | null; rows: number }
  usda?: { version: string | null; rows: number } // missing from a server before USDA
  off?: { version: string | null; rows: number }
}
/** GET /api/foods/import (server/food-data/import-runner.ts): the food import run by the server. */
export type FoodImportStatus = {
  state: 'idle' | 'running' | 'failed'
  mode: 'auto' | 'manual' | 'off' // FOOD_IMPORT; off: not started from the app
  country?: { code: string; name: string }
  stage?: 'bls' | 'usda' | 'off' | 'index' | 'done'
  bytes?: number
  totalBytes?: number
  products?: number
  kept?: number
  startedAt?: string
  finishedAt?: string
  error?: string
  lastSuccessAt?: string
  trigger?: 'first-start' | 'schedule' | 'country' | 'manual'
}
export type OtherSearch = { items: FoodItem[]; error: null | 'rateLimited' | 'timeout' | 'unavailable' }
/** A suggested food (server/diary/your-foods.ts): last is how it was logged in that meal; steady = the same amount the last 3 times there. */
export type SuggestedFood = YourFood & { steady?: boolean } // answers saved offline before steady existed have none
/** One of the meal's usual foods with its usual amount. */
export type UsualFood = { food: YourFood; amount: AmountChoice }
export type Suggestions = { favourites: YourFood[]; recent: SuggestedFood[]; usual?: UsualFood[] } // usual: as steady

/** The body of POST/PUT /api/your-foods. */
export type FoodInput = {
  name: string
  brand: string | null
  unit: Unit
  nutrients: FoodNutrients
  portions: Portion[]
  barcodes: string[]
  favourite: boolean
}

export type { MealKey }
export type Meal = { key: MealKey; name: string }

export type DiaryEntry = {
  id: number
  date: string
  meal: MealKey
  foodId: number | null
  quick: boolean // quick add: no food, no amount
  name: string
  brand: string | null
  amount: number | null
  unit: Unit | null
  portionName: string | null
  portionCount: number | null
  nutrients: FoodNutrients // of the eaten amount
  portions: Portion[] // of the food now
  createdAt: string
}

export type Totals = Record<NutrientKey, number>

export type DiaryDay = {
  date: string
  complete: boolean
  meals: (Meal & { entries: DiaryEntry[]; totals: Totals })[]
  totals: Totals
  copyable?: MealKey[] // the meals that had something the day before (missing in copies saved by older versions)
}

/** How much of a food: grams/ml, or a number of one of its portions. */
export type AmountChoice = { amount: number; portionName: string | null; portionCount: number | null }

/** A food with an amount in a recipe or combo (server/diary/items.ts). */
export type Item = {
  foodId: number
  food: YourFood // as it is now
  amount: number // in the food's unit
  portionName: string | null // entered as portions (a label)
  portionCount: number | null
  nutrients: FoodNutrients // of the amount
}

/** GET /api/recipes/:id: the recipe's food (per 100 g, "Portion") plus how it is made. */
export type Recipe = YourFood & { cookedWeight: number | null; servings: number | null; rawWeight: number; ingredients: Item[] }

export type Combo = {
  id: number
  name: string
  favourite: boolean
  archived: boolean
  items: Item[]
  totals: FoodNutrients
  uses: number
  lastUsed: string | null
}
