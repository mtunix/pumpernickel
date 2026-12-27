import type { Messages } from '../en/index.ts'

export const diary: Messages['diary'] = {
  meals: {
    label: 'Mahlzeiten',
    addTo: (meal) => `Zu ${meal} hinzufügen`,
    waitingToSync: 'Wartet aufs Senden',
    copyFromYesterday: 'Von gestern übernehmen',
    copyDayFromYesterday: 'Ganzen Tag von gestern übernehmen',
    nothingInMealYesterday: (meal) => `Gestern wurde bei ${meal} nichts eingetragen.`,
    nothingYesterday: 'Gestern wurde nichts eingetragen.',
    saveAsCombo: 'Als Kombi speichern',
    dayComplete: 'Tag vollständig',
    dayCompleteAutomatic: 'Automatisch, sobald der Tag vorbei ist',
    comboSaved: (name) => `Als Kombi „${name}“ gespeichert. Sie erscheint beim Hinzufügen.`,
  },
  editEntry: {
    title: 'Eintrag ändern',
    description: 'Ändere die Menge oder die Mahlzeit oder lösche den Eintrag.',
  },
  saveCombo: {
    title: 'Als Kombi speichern',
    description: (meal) => `Die Lebensmittel von ${meal} mit ihren Mengen, um sie mit einem Tipp wieder einzutragen. Schnelleinträge bleiben außen vor.`,
    submit: 'Kombi speichern',
  },

  sheet: {
    description: (meal) => `Lebensmittel bei ${meal} eintragen.`,
    howMuch: 'Wie viel?',
    logCombo: 'Kombi eintragen',
    createFood: 'Lebensmittel anlegen',
    createAndContinue: 'Anlegen und weiter',
    kcalUnknown: 'Die Lebensmitteldatenbank kennt die kcal nicht. Trag sie vom Etikett ein.',
    added: (food, amount) => `Hinzugefügt: ${food}, ${amount}.`,
  },

  quickAdd: 'Schnelleintrag',
  quick: {
    intro:
      'Ein einmaliger Eintrag, z. B. beim Essengehen: Bei deinen Lebensmitteln wird nichts gespeichert. Lass kcal leer, um sie aus den Makros zu berechnen.',
    ofWhichSugar: 'davon Zucker (g)',
    ofWhichSaturated: 'davon gesättigte (g)',
    fromMacrosPlaceholder: 'aus Makros',
    fromMacros: (kcal) => `≈ ${kcal} kcal aus Makros`,
  },

  search: {
    label: 'Lebensmittel suchen',
    failed: 'Die Suche hat nicht geantwortet. Prüfe die Verbindung und versuch es nochmal.',
    onlyYours: 'Nur deine eigenen Lebensmittel werden durchsucht.',
    offline: 'Offline: Nur deine Lebensmittel werden durchsucht. Für allgemeine Lebensmittel und Produkte braucht die Suche eine Verbindung.',
    yours: 'Deine',
    generic: 'Allgemein',
    genericBls: 'Allgemein (BLS)',
    genericUsda: 'Allgemein (USDA)',
    products: 'Produkte',
    productsIn: (country) => `Produkte (${country})`,
    nothingFound: 'Nichts gefunden.',
    nothingFoundIn: (country) => `Nichts gefunden (${country}).`,
    tryOther: 'Versuch andere Wörter oder die anderen Länder.',
    nothingInYours: 'Nichts in deinen Lebensmitteln gefunden.',
    otherCountries: 'Andere Länder',
    otherCountriesFound: 'In anderen Ländern gefunden',
    searchingOff: 'Durchsuche Open Food Facts…',
    nothingInOthers: 'In anderen Ländern nichts gefunden.',
    liveErrors: {
      rateLimited: 'Open Food Facts erlaubt nur wenige Suchen pro Minute. Versuch es in einer Minute nochmal.',
      timeout: 'Open Food Facts hat nicht rechtzeitig geantwortet. Versuch es später nochmal.',
      unavailable: 'Open Food Facts ist gerade nicht erreichbar. Versuch es später nochmal.',
    },
    creditsBls: 'Lebensmitteldaten: BLS 4.0 © Max Rubner-Institut (CC BY 4.0) und die Mitwirkenden von Open Food Facts (ODbL). Mehr → Über.',
    creditsUsda: 'Lebensmitteldaten: USDA FoodData Central (gemeinfrei) und die Mitwirkenden von Open Food Facts (ODbL). Mehr → Über.',
    creditsOff: 'Lebensmitteldaten: die Mitwirkenden von Open Food Facts (ODbL). Mehr → Über.',
    typeTwoLetters: 'Gib mindestens 2 Buchstaben ein. Lebensmittel, die du einträgst, erscheinen beim nächsten Mal hier.',
    favourites: 'Favoriten',
    favourite: 'Favorit',
    recipe: 'Rezept',
    suggested: 'Vorschläge',
    combos: 'Kombis',
    addAmount: (amount, food) => `${amount} ${food} hinzufügen`,
  },

  usual: {
    // the meal's name can be any word (and gender), so not "Dein übliches …"
    title: (meal) => `Wie immer: ${meal}`,
    log: (food) => `${food} eintragen`,
    logFoods: (n, kcal) => `${n} Lebensmittel eintragen · ${kcal} kcal`,
  },

  combo: {
    label: 'Kombi',
    foods: 'Lebensmittel',
    theseFoods: 'Diese Lebensmittel',
    add: (n) => `${n} Lebensmittel hinzufügen`,
  },

  amount: {
    label: 'Menge',
    meal: 'Mahlzeit',
    nutrients: 'Nährwerte',
    perHundred: (kcal, unit) => `${kcal} kcal pro 100 ${unit}`,
    kcalMismatch:
      'Die kcal passen nicht zu Eiweiß, Kohlenhydraten und Fett (4/4/9 kcal pro g). Prüf das Etikett; du kannst das Lebensmittel nach dem Eintragen unter Mehr → Lebensmittel korrigieren.',
    numberOfPortions: 'Anzahl Portionen',
    amountIn: (unit) => `Menge (${unit})`,
    unit: 'Einheit',
    thisAmount: 'Diese Menge',
  },
}
