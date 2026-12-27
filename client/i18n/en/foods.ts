// More → Foods: your foods, recipes and combos (diary/FoodsPage.tsx, diary/FoodForm.tsx, diary/RecipesPanel.tsx,
// diary/CombosPanel.tsx, diary/ItemRows.tsx). The food form is also the one for a new food from the search or the
// scanner (AddFoodSheet).

export const foods = {
  tabs: { foods: 'Foods', recipes: 'Recipes', combos: 'Combos' },
  /** The badge on a row of your foods. */
  kinds: { own: 'Own', copy: 'Copy', recipe: 'Recipe' },
  favourite: 'Favourite',
  restore: 'Restore',
  /** "logged 3×" on a row of the lists. */
  logged: (n: number) => `logged ${n}×`,
  /** "123 kcal / 100 g" on a row of the lists (kcal formatted). */
  kcalPer100: (kcal: string, unit: string) => `${kcal} kcal / 100 ${unit}`,
  kcal: (kcal: string) => `${kcal} kcal`,

  /** The Foods tab: your own foods, your copies of reference foods, your recipes. */
  yours: {
    allFoods: 'All foods',
    newFood: 'New food',
    create: 'Create',
    search: 'Search your foods',
    searchHint: 'Search your foods', // in the empty field, which is short on a phone
    list: 'Your foods',
    noArchived: 'No archived foods.',
    nothingFound: 'Nothing found.',
    empty: 'No foods yet. Foods you log and foods you create show up here.',
    usedIn: (n: number) => (n === 1 ? 'in 1 recipe/combo' : `in ${n} recipes/combos`),
    /** What a copy was copied from: put into copyNote. */
    copyOf: { bls: 'a BLS food', usda: 'a USDA food', product: 'a product' },
    copyNote: (of: string) =>
      `Your copy of ${of}. Changes are your correction; imports never overwrite them. Logged days keep the values they were logged with.`,
  },

  /** The own-food form (per 100 g or ml, portions, barcodes). */
  form: {
    label: 'Food',
    unit: 'Unit',
    brand: 'Brand (optional)',
    per100: (unit: string) => `Per 100 ${unit}`,
    /** A nutrient field's label: "Protein (g)"; the nutrient names are common.nutrients. */
    grams: (nutrient: string) => `${nutrient} (g)`,
    /** The sub-nutrients, as on a food label ("of which sugar"). */
    ofWhichSugar: 'of which sugar',
    ofWhichSaturated: 'of which saturated',
    enterNumber: (label: string) => `${label}: enter a number.`,
    /** Placeholder of a nutrient field left empty. */
    unknown: 'unknown',
    portions: 'Portions',
    portionName: (i: number) => `Portion ${i} name`,
    portionExample: 'e.g. 1 slice',
    portionAmount: (i: number, unit: string) => `Portion ${i} amount (${unit})`,
    removePortion: (i: number) => `Remove portion ${i}`,
    addPortion: 'Add portion',
    barcodes: 'Barcodes',
    barcode: (i: number) => `Barcode ${i}`,
    removeBarcode: (i: number) => `Remove barcode ${i}`,
    addBarcode: 'Add barcode',
  },

  recipes: {
    newRecipe: 'New recipe',
    allRecipes: 'All recipes',
    list: 'Recipes',
    noArchived: 'No archived recipes.',
    empty: 'No recipes yet. A recipe adds up its ingredients; log it by the gram or by the portion.',
    ingredientCount: (n: number) => (n === 1 ? '1 ingredient' : `${n} ingredients`),
    /** "portion 250 g" on a row of the list. */
    portion: (weight: string) => `portion ${weight}`,
    loggedKeep: 'Logged days keep the values they were logged with.',
    form: 'Recipe',
    ingredients: 'Ingredients',
    ingredientsRaw: 'Ingredients (raw)',
    addIngredient: 'Add ingredient',
    noRecipeInRecipe: "A recipe can't be an ingredient.",
    remove: (name: string) => `Remove ${name}`,
    enterEveryAmount: 'Enter the amount of every ingredient.',
    numbersOrEmpty: 'Cooked weight and portions must be numbers (or empty).',
    cookedWeight: (unit: string) => `Cooked weight (${unit})`,
    /** Placeholder of the cooked weight: the raw weight added up. */
    raw: (weight: string) => `raw ${weight}`,
    portions: 'Portions',
    weighHint: 'Weigh the pot after cooking for the cooked weight (water boils off or is soaked up); without it the raw weights are added up (ml count as g).',
    /** The previews' labels and captions. */
    per100Label: 'Per 100 g',
    per100: 'per 100 g',
    perPortionLabel: 'Per portion',
    perPortion: (weight: string) => `per portion (${weight})`,
    create: 'Create recipe',
  },

  combos: {
    newCombo: 'New combo',
    allCombos: 'All combos',
    list: 'Combos',
    noArchived: 'No archived combos.',
    empty: 'No combos yet. A combo logs several foods with one tap; save a meal on Today as one, or make one here.',
    form: 'Combo',
    foods: 'Foods',
    addFood: 'Add food',
    enterEveryAmount: 'Enter the amount of every food.',
    total: 'Total',
    create: 'Create combo',
  },

  /** A recipe ingredient or combo item (diary/ItemRows.tsx). */
  item: {
    amountOf: (name: string) => `Amount of ${name}`,
  },
}
