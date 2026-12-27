// Meals and adding food: the meals on Today (diary/DiaryMeals.tsx), the add sheet
// (diary/AddFoodSheet.tsx) with quick add (diary/QuickAddForm.tsx), the food search (diary/FoodSearch.tsx and
// FoodLists.tsx), the amount (diary/AmountStep.tsx), a combo (diary/ComboStep.tsx), the usual foods
// (diary/UsualCard.tsx). Meal names come from the server; food names are not
// translated.

export const diary = {
  meals: {
    label: 'Meals',
    /** The "+" of a meal, and the add sheet's title. */
    addTo: (meal: string) => `Add to ${meal}`,
    waitingToSync: 'Waiting to sync',
    copyFromYesterday: 'Copy from yesterday',
    copyDayFromYesterday: 'Copy whole day from yesterday',
    nothingInMealYesterday: (meal: string) => `Nothing was logged in ${meal} yesterday.`,
    nothingYesterday: 'Nothing was logged yesterday.',
    saveAsCombo: 'Save as combo',
    dayComplete: 'Day complete',
    dayCompleteAutomatic: 'Automatic once the day is over',
    comboSaved: (name: string) => `Saved as combo "${name}". It shows up in the add sheet.`,
  },
  /** Tapping an entry. */
  editEntry: {
    title: 'Change entry',
    description: 'Change the amount or meal, or delete the entry.',
  },
  saveCombo: {
    title: 'Save as combo',
    description: (meal: string) => `The foods of ${meal} with their amounts, to log them again with one tap. Quick adds are left out.`,
    submit: 'Save combo',
  },

  /** The add sheet's steps. */
  sheet: {
    description: (meal: string) => `Log food in ${meal}.`,
    howMuch: 'How much?',
    logCombo: 'Log combo',
    createFood: 'Create food',
    createAndContinue: 'Create and continue',
    /** Over the filled in form, for a product nobody has entered the kcal of (Open Food Facts). */
    kcalUnknown: "The food database doesn't know its kcal. Add them from the label.",
    /** After "+" on a suggested food: "Added Oats, 50 g." */
    added: (food: string, amount: string) => `Added ${food}, ${amount}.`,
  },

  /** A one-off entry without a food; its default name is quickAdd too. */
  quickAdd: 'Quick add',
  quick: {
    intro: 'A one-off entry, e.g. eating out: nothing is saved to your foods. Leave kcal empty to count it from the macros.',
    /** Under carbs and fat: "of which sugar (g)". */
    ofWhichSugar: 'of which sugar (g)',
    ofWhichSaturated: 'of which saturated (g)',
    /** The kcal field's placeholder. */
    fromMacrosPlaceholder: 'from macros',
    fromMacros: (kcal: string) => `≈ ${kcal} kcal from macros`,
  },

  search: {
    label: 'Search foods',
    failed: "The search didn't answer. Check the connection and try again.",
    onlyYours: 'Only your own foods are searched.',
    offline: 'Offline: only your foods are searched. Generic foods and products: search needs a connection.',
    yours: 'Yours',
    generic: 'Generic',
    genericBls: 'Generic (BLS)',
    genericUsda: 'Generic (USDA)',
    products: 'Products',
    productsIn: (country: string) => `Products in ${country}`,
    nothingFound: 'Nothing found.',
    nothingFoundIn: (country: string) => `Nothing found in ${country}.`,
    tryOther: 'Try other words or the other countries.',
    nothingInYours: 'Nothing found in your foods.',
    otherCountries: 'Other countries',
    otherCountriesFound: 'Other countries found',
    searchingOff: 'Searching Open Food Facts…',
    nothingInOthers: 'Nothing found in other countries.',
    /** Live Open Food Facts search errors. */
    liveErrors: {
      rateLimited: 'Open Food Facts allows only a few searches per minute. Try again in a minute.',
      timeout: "Open Food Facts didn't answer in time. Try again later.",
      unavailable: "Open Food Facts can't be reached right now. Try again later.",
    },
    /** The credit line under the results, by the generic source in use. */
    creditsBls: 'Food data: BLS 4.0 © Max Rubner-Institut (CC BY 4.0) and the Open Food Facts contributors (ODbL). More → About.',
    creditsUsda: 'Food data: USDA FoodData Central (public domain) and the Open Food Facts contributors (ODbL). More → About.',
    creditsOff: 'Food data: the Open Food Facts contributors (ODbL). More → About.',
    typeTwoLetters: 'Type at least 2 letters. Foods you log show up here next time.',
    favourites: 'Favourites',
    favourite: 'Favourite',
    /** A recipe among the search results: the mark beside its name, and its second line. */
    recipe: 'Recipe',
    suggested: 'Suggested',
    combos: 'Combos',
    /** The one-tap "+" of a suggested food: "Add 50 g Oats". */
    addAmount: (amount: string, food: string) => `Add ${amount} ${food}`,
  },

  /** "Your usual breakfast": the meal's usual foods. */
  usual: {
    title: (meal: string) => `Your usual ${meal}`,
    log: (food: string) => `Log ${food}`,
    logFoods: (n: number, kcal: string) => `Log ${n === 1 ? '1 food' : `${n} foods`} · ${kcal} kcal`,
  },

  combo: {
    label: 'Combo',
    foods: 'Foods',
    theseFoods: 'These foods',
    add: (n: number) => `Add ${n} ${n === 1 ? 'food' : 'foods'}`,
  },

  amount: {
    label: 'Amount',
    meal: 'Meal',
    nutrients: 'Nutrients',
    perHundred: (kcal: string, unit: string) => `${kcal} kcal per 100 ${unit}`,
    kcalMismatch:
      "The kcal don't match protein, carbs and fat (4/4/9 kcal per g). Check the label; you can correct the food under More → Foods after logging it.",
    numberOfPortions: 'Number of portions',
    amountIn: (unit: string) => `Amount (${unit})`,
    unit: 'Unit',
    thisAmount: 'This amount',
  },
}
