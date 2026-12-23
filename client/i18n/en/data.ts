// More → Data: the downloads (data/DataPage.tsx), the OpenNutriTracker import (data/OntImportCard.tsx), the food
// database and food country (food-data/FoodDatabaseCard.tsx) and the food import's progress (food-data/FoodImport.tsx,
// also in the setup).

/** A count with its noun: the count comes formatted ("1,234"), n decides the plural. */
const plural = (one: string, many: string) => (n: number, count: string) => `${count} ${n === 1 ? one : many}`

export const data = {
  download: {
    title: 'Your data',
    description:
      'Download everything, e.g. as an extra backup or for a spreadsheet. The JSON has every table: training, profile, weights, activities, foods and the diary.',
    json: 'All data (JSON)',
    sets: 'Logged sets (CSV)',
    diary: 'Food diary (CSV)',
  },

  /** Import from OpenNutriTracker (data/OntImportCard.tsx). */
  ont: {
    title: 'Import from OpenNutriTracker',
    description:
      'In ONT: Settings → Export / Import App Data → Export (JSON or CSV). Choose the zip here: you see what would be imported before anything is saved. Importing the same file again adds nothing.',
    file: 'Export file (.zip)',
    reading: 'Reading…',
    uploadFailed: (status: number) => `Upload failed (${status})`,
    import: 'Import',
    diaryEntries: plural('diary entry', 'diary entries'),
    foods: plural('food', 'foods'),
    weighIns: plural('weigh-in', 'weigh-ins'),
    activities: plural('activity', 'activities'),
    /** "on 3 days" */
    days: plural('day', 'days'),
    /** "3 days marked complete" */
    markedDays: plural('day', 'days'),
    dates: plural('date', 'dates'),
    newEntries: plural('new entry', 'new entries'),
    newFoods: plural('new food', 'new foods'),
    quickAdds: plural('quick add', 'quick adds'),
    newWeighIns: plural('new weigh-in', 'new weigh-ins'),
    newActivities: plural('new activity', 'new activities'),
    /** After the import: "Imported 9 diary entries, 2 foods, 3 weigh-ins and 0 activities; 3 days marked complete." */
    imported: (entries: string, foods: string, weights: string, activities: string, completeDays?: string) =>
      `Imported ${entries}, ${foods}, ${weights} and ${activities}${completeDays ? `; ${completeDays} marked complete` : ''}.`,
    /** The summary before the import (a dry run). */
    summary: 'Import summary',
    format: (format: string) => `${format} export`,
    dayStart: (time: string) => ` (ONT days start at ${time})`,
    /** More dates than shown: "5 Oct, 6 Oct, … and 3 more". */
    moreDates: (n: number) => ` and ${n} more`,
    diaryLabel: 'Diary:',
    diary: (newEntries: string, days: string, importedBefore: number, newFoods: string, quickAdds: string) =>
      `${newEntries} on ${days}${importedBefore > 0 ? `, ${importedBefore} imported before` : ''}. ${newFoods} from your custom foods and recipes; ${quickAdds}; other products are kept as entries with their nutrients.`,
    weightsLabel: 'Weights:',
    weights: (newWeighIns: string, same: number) => `${newWeighIns}${same > 0 ? `, ${same} you already have` : ''}.`,
    activitiesLabel: 'Activities:',
    activitiesText: (newActivities: string, importedBefore: number) =>
      `${newActivities} with ONT's minutes and kcal${importedBefore > 0 ? `, ${importedBefore} imported before` : ''}.`,
    /** ONT activities without an exact match: "rowing machine (02080 → 02070)". */
    approximate: (list: string) => ` Closest activity type for: ${list}.`,
    /** Dates with data of yours: what to do with them. */
    conflict: (what: string, dates: string, list: string) => `${what} on ${dates}: ${list}`,
    skip: 'Skip these dates (keep yours)',
    diaryConflict: { what: 'Your own entries', label: 'Days with entries', replace: 'Replace your entries' },
    weightConflict: { what: 'A different weight of yours', label: 'Different weights', replace: "Use ONT's weight" },
    activityConflict: { what: 'Your own activities', label: 'Days with activities', replace: 'Replace your activities' },
    markComplete: 'Mark imported days complete',
    markCompleteHint: 'Only if you logged everything in ONT: the adaptive TDEE uses complete days.',
    profile: 'From your ONT profile (not applied)',
    dailyGoal: (date: string, kcal: string, proteinG?: string) => `Daily goal on ${date}: ${kcal} kcal${proteinG ? `, protein ${proteinG} g` : ''}`,
    kcalAdjustment: (value: string) => `kcal adjustment: ${value}`,
    macros: (carbs: string, protein: string, fat: string) => `Macros: ${carbs} % carbs, ${protein} % protein, ${fat} % fat`,
    lastWeight: (weight: string, date: string) => `Last weight: ${weight} on ${date}`,
    noProfile: 'ONT exports no height, birthday or activity level; set your profile by hand.',
  },

  /** The food country and the food database (food-data/FoodDatabaseCard.tsx); country names in German from Intl. */
  foodDatabase: {
    adminOnly: 'An admin chooses the food country and starts its import: they are the same for everyone here.',
    title: 'Food database',
    description: 'Generic foods and products for the food search, for one country. Rebuilt monthly from the sources.',
    countryLabel: 'Food country',
    statusFailed: "The food database status can't be loaded right now.",
    missing: 'There is no food database yet, so the search finds only your own foods.',
    mismatch: (database: string, country: string) => `The food database is for ${database}; it needs rebuilding for ${country}.`,
    // FOOD_IMPORT=off: whoever runs the server runs the import (docs/reference/food-data.md, "Food data")
    importOff: (country: string) => `The food import is run on the server, not from the app: run it for ${country}.`,
    switchGroup: 'Switch the food country',
    confirm: (country: string, size: string) =>
      `Switch to ${country}? The food database is rebuilt: about 10 minutes, downloads about ${size} GB; your own foods stay.`,
    switch: 'Switch',
    builtFor: (country: string, importedAt: string | null) => `For ${country}${importedAt ? `, imported ${importedAt}` : ''}.`,
    genericFoods: plural('generic food', 'generic foods'),
    products: plural('product', 'products'),
    /** "BLS 4.0: 11 generic foods", "Open Food Facts: 10 products" */
    source: (source: string, count: string) => `${source}: ${count}`,
    /**
     * A country's name as a sentence needs it where the plain name doesn't do (German: "für die Schweiz"), by ISO
     * code; undefined: the plain name. English uses the server's names ("the United Kingdom").
     */
    countryInSentence: (_code: string): string | undefined => undefined,
  },

  /** The server's food import (food-data/FoodImport.tsx): progress, failure, Rebuild now. */
  foodImport: {
    label: 'Food import',
    running: (country?: string) => (country ? `Building the food database for ${country}…` : 'Building the food database…'),
    stages: {
      bls: 'Reading the BLS generic foods',
      usda: 'Reading the USDA generic foods',
      off: 'Reading Open Food Facts',
      index: 'Building the search index',
      done: 'Finishing',
    },
    starting: 'Starting',
    offRead: 'Open Food Facts read',
    kept: (kept: number, keptCount: string, read: string) => `${plural('product', 'products')(kept, keptCount)} kept of ${read} read`,
    duration: 'About 10 minutes; it goes on when you leave this page.',
    failed: (error?: string) => `Last import failed: ${error ?? 'no reason given.'}`,
    retry: 'Retry',
    build: 'Build now',
    rebuild: 'Rebuild now',
  },
}
