// Shapes of the food and diary API's JSON (server/foods/item.ts, server/diary/*.ts).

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

export const nutrientKeys = ['kcal', 'protein', 'carbs', 'sugar', 'fat', 'saturatedFat', 'fibre', 'salt'] as const
export type NutrientKey = (typeof nutrientKeys)[number]

export type Unit = 'g' | 'ml'
export type Portion = { name: string; amount: number } // amount in the food's unit

/** Every food the search returns: "food:<id>" (yours), "bls:<code>", "off:<barcode>". */
export type FoodItem = {
  id: string
  source: string // own | copy | recipe | bls | off | off-live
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
  uses: number
  lastUsed: string | null
  last: { amount: number; portionName: string | null; portionCount: number | null } | null
}

export const isYourFood = (food: FoodItem): food is YourFood => food.id.startsWith('food:')

export type FoodSearch = { yours: YourFood[]; generic: FoodItem[]; germany: FoodItem[]; databaseMissing: boolean }
export type OtherSearch = { items: FoodItem[]; error: null | 'rateLimited' | 'timeout' | 'unavailable' }
export type Suggestions = { favourites: YourFood[]; recent: YourFood[] }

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

export type MealKey = 'breakfast' | 'lunch' | 'dinner' | 'snacks'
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
}

/** How much of a food: grams/ml, or a number of one of its portions. */
export type AmountChoice = { amount: number; portionName: string | null; portionCount: number | null }
