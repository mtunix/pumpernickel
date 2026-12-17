import type { Messages } from '../en/index.ts'

const plural =
  (one: string, many: string) =>
  (n: number, count: string) =>
    `${count} ${n === 1 ? one : many}`

/** Countries that take an article after "für" / "auf" (the same form in both): "für die Schweiz". */
const withArticle: Record<string, string> = {
  CH: 'die Schweiz',
  GB: 'das Vereinigte Königreich',
  NL: 'die Niederlande',
  US: 'die USA',
}

export const data: Messages['data'] = {
  download: {
    title: 'Deine Daten',
    description:
      'Lade alles herunter, z. B. als zusätzliches Backup oder für eine Tabellenkalkulation. Das JSON enthält jede Tabelle: Training, Profil, Gewichte, Aktivitäten, Lebensmittel und das Tagebuch.',
    json: 'Alle Daten (JSON)',
    sets: 'Eingetragene Sätze (CSV)',
    diary: 'Ernährungstagebuch (CSV)',
  },

  ont: {
    title: 'Import aus OpenNutriTracker',
    description:
      'In ONT: Settings → Export / Import App Data → Export (JSON oder CSV). Wähle hier die ZIP-Datei: Du siehst, was importiert würde, bevor etwas gespeichert wird. Dieselbe Datei noch einmal zu importieren, fügt nichts hinzu.',
    file: 'Exportdatei (.zip)',
    reading: 'Wird gelesen…',
    uploadFailed: (status) => `Hochladen fehlgeschlagen (${status})`,
    import: 'Importieren',
    diaryEntries: plural('Tagebucheintrag', 'Tagebucheinträge'),
    foods: plural('Lebensmittel', 'Lebensmittel'),
    weighIns: plural('Gewicht', 'Gewichte'),
    activities: plural('Aktivität', 'Aktivitäten'),
    days: plural('Tag', 'Tagen'),
    markedDays: plural('Tag', 'Tage'),
    dates: plural('Tag', 'Tagen'),
    newEntries: plural('neuer Eintrag', 'neue Einträge'),
    newFoods: plural('neues Lebensmittel', 'neue Lebensmittel'),
    quickAdds: plural('Schnelleintrag', 'Schnelleinträge'),
    newWeighIns: plural('neues Gewicht', 'neue Gewichte'),
    newActivities: plural('neue Aktivität', 'neue Aktivitäten'),
    imported: (entries, foods, weights, activities, completeDays) =>
      `Importiert: ${entries}, ${foods}, ${weights} und ${activities}${completeDays ? `; ${completeDays} als vollständig markiert` : ''}.`,
    summary: 'Import-Übersicht',
    format: (format) => `${format}-Export`,
    dayStart: (time) => ` (ONT-Tage beginnen um ${time})`,
    moreDates: (n) => ` und ${n} weitere`,
    diaryLabel: 'Tagebuch:',
    diary: (newEntries, days, importedBefore, newFoods, quickAdds) =>
      `${newEntries} an ${days}${importedBefore > 0 ? `, ${importedBefore} schon früher importiert` : ''}. ${newFoods} aus deinen eigenen Lebensmitteln und Rezepten; ${quickAdds}; andere Produkte werden als Einträge mit ihren Nährwerten übernommen.`,
    weightsLabel: 'Gewichte:',
    weights: (newWeighIns, same) => `${newWeighIns}${same > 0 ? `, ${same} hast du schon` : ''}.`,
    activitiesLabel: 'Aktivitäten:',
    activitiesText: (newActivities, importedBefore) =>
      `${newActivities} mit den Minuten und kcal aus ONT${importedBefore > 0 ? `, ${importedBefore} schon früher importiert` : ''}.`,
    approximate: (list) => ` Nächstliegende Aktivitätsart für: ${list}.`,
    conflict: (what, dates, list) => `${what} an ${dates}: ${list}`,
    skip: 'Diese Daten überspringen (deine behalten)',
    diaryConflict: { what: 'Deine eigenen Einträge', label: 'Tage mit Einträgen', replace: 'Deine Einträge ersetzen' },
    weightConflict: { what: 'Ein anderes Gewicht von dir', label: 'Abweichende Gewichte', replace: 'Gewicht aus ONT nehmen' },
    activityConflict: { what: 'Deine eigenen Aktivitäten', label: 'Tage mit Aktivitäten', replace: 'Deine Aktivitäten ersetzen' },
    markComplete: 'Importierte Tage als vollständig markieren',
    markCompleteHint: 'Nur, wenn du in ONT alles eingetragen hast: Die adaptive Schätzung nutzt vollständige Tage.',
    profile: 'Aus deinem ONT-Profil (nicht übernommen)',
    dailyGoal: (date, kcal, proteinG) => `Tagesziel am ${date}: ${kcal} kcal${proteinG ? `, Eiweiß ${proteinG} g` : ''}`,
    kcalAdjustment: (value) => `kcal-Anpassung: ${value}`,
    macros: (carbs, protein, fat) => `Makros: ${carbs} % Kohlenhydrate, ${protein} % Eiweiß, ${fat} % Fett`,
    lastWeight: (weight, date) => `Letztes Gewicht: ${weight} am ${date}`,
    noProfile: 'ONT exportiert weder Größe noch Geburtstag noch Aktivitätslevel; stell dein Profil von Hand ein.',
  },

  foodDatabase: {
    adminOnly: 'Das Lebensmittel-Land und seinen Import wählt ein Admin: Sie sind hier für alle gleich.',
    title: 'Lebensmitteldatenbank',
    description:
      'Allgemeine Lebensmittel und Produkte für die Lebensmittelsuche, für ein Land. Wird monatlich aus den Quellen neu aufgebaut.',
    countryLabel: 'Lebensmittel-Land',
    statusFailed: 'Der Status der Lebensmitteldatenbank kann gerade nicht geladen werden.',
    missing: 'Es gibt noch keine Lebensmitteldatenbank, darum findet die Suche nur deine eigenen Lebensmittel.',
    mismatch: (database, country) => `Die Lebensmitteldatenbank ist für ${database}; sie muss für ${country} neu aufgebaut werden.`,
    importOff: (country) => `Der Lebensmittelimport läuft auf dem Server, nicht in der App: Starte ihn dort für ${country}.`,
    switchGroup: 'Lebensmittel-Land umstellen',
    confirm: (country, size) =>
      `Auf ${country} umstellen? Die Lebensmitteldatenbank wird neu aufgebaut: etwa 10 Minuten, lädt etwa ${size} GB herunter; deine eigenen Lebensmittel bleiben.`,
    switch: 'Umstellen',
    builtFor: (country, importedAt) => `Für ${country}${importedAt ? `, importiert am ${importedAt}` : ''}.`,
    genericFoods: plural('allgemeines Lebensmittel', 'allgemeine Lebensmittel'),
    products: plural('Produkt', 'Produkte'),
    source: (source, count) => `${source}: ${count}`,
    countryInSentence: (code) => withArticle[code],
  },

  foodImport: {
    label: 'Lebensmittelimport',
    running: (country) => (country ? `Lebensmitteldatenbank für ${country} wird aufgebaut…` : 'Lebensmitteldatenbank wird aufgebaut…'),
    stages: {
      bls: 'Allgemeine Lebensmittel aus dem BLS werden gelesen',
      usda: 'Allgemeine Lebensmittel von USDA werden gelesen',
      off: 'Open Food Facts wird gelesen',
      index: 'Suchindex wird aufgebaut',
      done: 'Wird abgeschlossen',
    },
    starting: 'Startet',
    offRead: 'Open Food Facts gelesen',
    kept: (kept, keptCount, read) => `${plural('Produkt', 'Produkte')(kept, keptCount)} von ${read} gelesenen behalten`,
    duration: 'Etwa 10 Minuten; es läuft weiter, wenn du diese Seite verlässt.',
    failed: (error) => `Letzter Import fehlgeschlagen: ${error ?? 'kein Grund angegeben.'}`,
    retry: 'Nochmal versuchen',
    build: 'Jetzt aufbauen',
    rebuild: 'Jetzt neu aufbauen',
  },
}
