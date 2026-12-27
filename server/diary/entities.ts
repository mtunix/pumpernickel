// The diary's tables: your foods with their barcodes and portions, the meals' names, the entries and the days marked
// complete, the ingredients of recipes, and combos. The modules named after each topic read and write them; the
// …Tables lists say which of them the export holds (export.ts).
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, FlagType, RealType } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

/**
 * Your foods: own ones (from a label), copies of reference foods (made the first time one is logged; editing a copy is
 * your correction, an import never touches it) and recipes (kind 'recipe', their ingredients in recipe_ingredients, see
 * recipes.ts). Nutrients per 100 g or 100 ml of unit; NULL = not known.
 */
export const Food = defineEntity({
  name: 'Food',
  tableName: 'foods',
  properties: {
    id: p.integer().primary().autoincrement(),
    kind: p.text(), // 'own', 'copy' or 'recipe'
    refId: p.text().nullable(), // copies: the reference food ("bls:C133000", "off:4000417025005")
    name: p.text(),
    brand: p.text().nullable(),
    unit: p.text(), // 'g' or 'ml'
    kcal: p.type(RealType),
    protein: p.type(RealType).nullable(),
    carbs: p.type(RealType).nullable(),
    sugar: p.type(RealType).nullable(),
    fat: p.type(RealType).nullable(),
    saturatedFat: p.type(RealType).nullable(),
    fibre: p.type(RealType).nullable(),
    salt: p.type(RealType).nullable(),
    favourite: p.type(FlagType).default(0),
    archived: p.type(FlagType).default(0), // hidden from search and pickers; logged entries keep their snapshot
    createdAt: p.text(), // ISO timestamp
    updatedAt: p.text(),
    recipeWeight: p.type(RealType).nullable(), // recipes: cooked weight in g; NULL = sum of the ingredients
    recipePortions: p.type(RealType).nullable(), // recipes: number of portions; NULL = none
    userId: owner, // the person's (owner.ts)
    alcohol: p.type(RealType).nullable(), // copies and recipes: g per 100, only for the kcal check; NULL = not known
  },
  uniques: [{ name: 'foods_ref_id_unique', properties: ['userId', 'refId'] }],
  checks: [
    { name: 'foods_kind_check', expression: "kind IN ('own', 'copy', 'recipe')" },
    { name: 'foods_name_check', expression: "name <> ''" },
    { name: 'foods_unit_check', expression: "unit IN ('g', 'ml')" },
    { name: 'foods_kcal_check', expression: 'kcal >= 0' },
    { name: 'foods_recipe_weight_check', expression: 'recipe_weight > 0' },
    { name: 'foods_recipe_portions_check', expression: 'recipe_portions > 0' },
  ],
})

/**
 * Barcodes as typed; the same code with or without leading zeros (UPC-A / EAN-13) is one barcode: barcodeKey is the
 * code without them (barcodeKey() in food-data/database.ts), unique, and every write sets it. A food's barcodes are
 * listed in the order they were entered in (position; before that column, the order of their rowids, which Postgres
 * lacks).
 */
export const FoodBarcode = defineEntity({
  name: 'FoodBarcode',
  tableName: 'food_barcodes',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    barcode: p.text().primary(),
    foodId: () => p.manyToOne(Food).mapToPk().fieldName('food_id').deleteRule('cascade').updateRule('no action'),
    barcodeKey: p.text().nullable(), // NULL only without a barcode, which a row never is
    position: p.integer().default(0), // the order the food's barcodes were entered in (0, 1, …)
  },
  uniques: [{ name: 'food_barcodes_barcode_key_unique', properties: ['userId', 'barcodeKey'] }],
  indexes: [{ name: 'food_barcodes_food', properties: ['foodId'] }],
})

/** "1 Scheibe = 40 g": amount in the food's unit. */
export const FoodPortion = defineEntity({
  name: 'FoodPortion',
  tableName: 'food_portions',
  properties: {
    id: p.integer().primary().autoincrement(),
    foodId: () => p.manyToOne(Food).mapToPk().fieldName('food_id').deleteRule('cascade').updateRule('no action'),
    name: p.text(),
    amount: p.type(RealType),
    position: p.integer(),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [{ name: 'food_portions_user', properties: ['userId'] }],
  uniques: [{ properties: ['foodId', 'name'] }],
  checks: [
    { name: 'food_portions_name_check', expression: "name <> ''" },
    { name: 'food_portions_amount_check', expression: 'amount > 0' },
  ],
})

/** Display names of the meals, when changed from the default. Entries store the key, so renaming changes no day. */
export const MealName = defineEntity({
  name: 'MealName',
  tableName: 'meal_names',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    meal: p.text().primary(), // breakfast | lunch | dinner | snacks
    name: p.text(),
  },
  checks: [{ name: 'meal_names_name_check', expression: "name <> ''" }],
})

/**
 * What was eaten. Each entry keeps a snapshot of the nutrients of the eaten amount, so changing or archiving the food
 * (or a new import) never changes a logged day. Quick adds have no food and no amount.
 */
export const DiaryEntry = defineEntity({
  name: 'DiaryEntry',
  tableName: 'diary_entries',
  properties: {
    id: p.integer().primary().autoincrement(),
    date: p.type(DayType), // YYYY-MM-DD
    meal: p.text(), // breakfast | lunch | dinner | snacks (names in meal_names)
    foodId: () => p.manyToOne(Food).mapToPk().fieldName('food_id').nullable().deleteRule('set null').updateRule('no action'),
    name: p.text(), // the food's name when logged
    brand: p.text().nullable(),
    amount: p.type(RealType).nullable(), // in unit; NULL for a quick add
    unit: p.text().nullable(), // 'g' or 'ml'
    portionName: p.text().nullable(), // logged as portions: amount = portionCount × that portion
    portionCount: p.type(RealType).nullable(),
    kcal: p.type(RealType),
    protein: p.type(RealType).nullable(), // grams in this entry; NULL = not known (counts as 0 in totals)
    carbs: p.type(RealType).nullable(),
    sugar: p.type(RealType).nullable(),
    fat: p.type(RealType).nullable(),
    saturatedFat: p.type(RealType).nullable(),
    fibre: p.type(RealType).nullable(),
    salt: p.type(RealType).nullable(),
    createdAt: p.text(), // ISO timestamp
    sort: p.integer(), // order within the date's meal
    comboId: () => p.manyToOne(Combo).mapToPk().fieldName('combo_id').nullable().deleteRule('set null').updateRule('no action'), // logged as part of this combo
    userId: owner, // the person's (owner.ts)
  },
  indexes: [
    { name: 'diary_entries_date', properties: ['userId', 'date', 'meal', 'sort'] },
    { name: 'diary_entries_food', properties: ['foodId'] },
    { name: 'diary_entries_food_date', properties: ['foodId', 'date'] },
    { name: 'diary_entries_combo', properties: ['comboId'] },
  ],
  checks: [
    { name: 'diary_entries_name_check', expression: "name <> ''" },
    { name: 'diary_entries_amount_check', expression: 'amount > 0' },
    { name: 'diary_entries_unit_check', expression: "unit IN ('g', 'ml')" },
    { name: 'diary_entries_kcal_check', expression: 'kcal >= 0' },
  ],
})

/** "I logged everything on this day" (the adaptive TDEE only uses complete days). */
export const DayStatus = defineEntity({
  name: 'DayStatus',
  tableName: 'day_status',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(),
    complete: p.type(FlagType).default(0),
  },
})

export const diaryTables = ['foods', 'food_barcodes', 'food_portions', 'meal_names', 'diary_entries', 'day_status']

/**
 * The ingredients of a recipe (foods.kind = 'recipe'). An ingredient is never a recipe itself. A food that is an
 * ingredient is archived instead of deleted, so foodId always points to a food.
 */
export const RecipeIngredient = defineEntity({
  name: 'RecipeIngredient',
  tableName: 'recipe_ingredients',
  properties: {
    id: p.integer().primary().autoincrement(),
    recipeId: () => p.manyToOne(Food).mapToPk().fieldName('recipe_id').deleteRule('cascade').updateRule('no action'),
    foodId: () => p.manyToOne(Food).mapToPk().fieldName('food_id').deleteRule('no action').updateRule('no action'),
    amount: p.type(RealType), // in the ingredient's unit
    portionName: p.text().nullable(), // entered as portions: amount = portionCount × that portion (just a label)
    portionCount: p.type(RealType).nullable(),
    position: p.integer(),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [
    { name: 'recipe_ingredients_recipe', properties: ['recipeId', 'position'] },
    { name: 'recipe_ingredients_food', properties: ['foodId'] },
    { name: 'recipe_ingredients_user', properties: ['userId'] },
  ],
  checks: [{ name: 'recipe_ingredients_amount_check', expression: 'amount > 0' }],
})

// On foods (see addedColumns in db.ts): recipe_weight (cooked weight in g) and recipe_portions, both optional.
export const recipeTables = ['recipe_ingredients']

/** A combo: foods logged together in one go (ComboItem). */
export const Combo = defineEntity({
  name: 'Combo',
  tableName: 'combos',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    favourite: p.type(FlagType).default(0),
    archived: p.type(FlagType).default(0), // hidden from the add sheet
    createdAt: p.text(), // ISO timestamp
    updatedAt: p.text(),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [{ name: 'combos_user', properties: ['userId'] }],
  checks: [{ name: 'combos_name_check', expression: "name <> ''" }],
})

/** A food in a combo. A food that is in a combo is archived instead of deleted, so foodId always points to a food. */
export const ComboItem = defineEntity({
  name: 'ComboItem',
  tableName: 'combo_items',
  properties: {
    id: p.integer().primary().autoincrement(),
    comboId: () => p.manyToOne(Combo).mapToPk().fieldName('combo_id').deleteRule('cascade').updateRule('no action'),
    foodId: () => p.manyToOne(Food).mapToPk().fieldName('food_id').deleteRule('no action').updateRule('no action'),
    amount: p.type(RealType), // in the food's unit
    portionName: p.text().nullable(), // entered as portions: amount = portionCount × that portion (just a label)
    portionCount: p.type(RealType).nullable(),
    position: p.integer(),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [
    { name: 'combo_items_combo', properties: ['comboId', 'position'] },
    { name: 'combo_items_food', properties: ['foodId'] },
    { name: 'combo_items_user', properties: ['userId'] },
  ],
  checks: [{ name: 'combo_items_amount_check', expression: 'amount > 0' }],
})

// diary_entries.combo_id (added column, see db.ts) marks entries logged from a combo.
export const comboTables = ['combos', 'combo_items']
