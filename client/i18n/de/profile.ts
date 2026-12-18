import type { Messages } from '../en/index.ts'

/** A sentence ending in a date: no second period after an abbreviated month ("ab 17. Nov."). */
const sentence = (text: string) => (text.endsWith('.') ? text : `${text}.`)

export const profile: Messages['profile'] = {
  body: {
    title: 'Körper',
    description: 'Für den Grundumsatz (Mifflin-St Jeor). Das Gewicht kommt vom Wiegen.',
    sex: 'Geschlecht',
    choose: 'Auswählen…',
    male: 'männlich',
    female: 'weiblich',
    birthDate: 'Geburtsdatum',
    heightCm: 'Größe (cm)',
    height: 'Größe',
    heightFt: 'Größe (ft)',
    heightIn: 'Größe (in)',
    pal: 'Aktivitätslevel (PAL)',
    palHint: (deskJob) => `Ein Tag ohne Training; Bürojob ≈ ${deskJob}`,
  },
  goal: {
    title: 'Ziel',
    goal: 'Ziel',
    cut: 'Abnehmen',
    maintain: 'Halten',
    gain: 'Zunehmen',
    goalWeight: (unit) => `Zielgewicht (${unit})`,
    goalWeightHint: 'Optional. „Heute“ zeigt, wenn du es erreicht hast.',
    paceIn: 'Tempo in',
    paceRate: '% Körpergewicht / Woche',
    paceKcal: 'kcal / Tag',
    ratePct: '% Körpergewicht pro Woche',
    deficit: 'Defizit (kcal/Tag)',
    surplus: 'Überschuss (kcal/Tag)',
    activityShare: 'Aktivitäts-kcal angerechnet (%)',
    activityShareHint: 'Anteil der Aktivitäts-kcal, der zum Tagesziel dazukommt',
  },
  pace: {
    noWeight: (unit) => `Trag ein Gewicht ein, um das in ${unit} und kcal zu sehen.`,
    byRate: (direction, perWeek, kcalPerDay) =>
      `= ${perWeek} pro Woche ${direction === 'cut' ? 'abnehmen' : 'zunehmen'}, etwa ${kcalPerDay} kcal am Tag ${direction === 'cut' ? 'unter' : 'über'} deiner Basis`,
    byKcal: (direction, perWeek, percent, weight) =>
      `= ${perWeek} pro Woche ${direction === 'cut' ? 'abnehmen' : 'zunehmen'} (${percent} % von ${weight})`,
    full: (first, perMonth, weight) => `${first}; ${perMonth} im Monat. Bezogen auf ${weight} (7-Tage-Schnitt).`,
  },
  macros: {
    title: 'Makros',
    macrosAs: 'Makros als',
    perKg: (unit) => `g pro ${unit} Körpergewicht (Kohlenhydrate füllen den Rest)`,
    ratio: '% der kcal',
    proteinPerKg: (unit) => `Eiweiß (${unit})`,
    fatPerKg: (unit) => `Fett, mindestens (${unit})`,
    proteinPct: 'Eiweiß (%)',
    carbsPct: 'Kohlenhydrate (%)',
    fatPct: 'Fett (%)',
  },
  nutrients: {
    title: 'Nährwerte',
    fibre: 'Ballaststoffe, mindestens (g)',
    salt: 'Salz, höchstens (g)',
    sugar: 'Zucker, höchstens (% kcal)',
    saturatedFat: 'Ges. Fettsäuren, höchstens (% kcal)',
  },
  base: {
    title: 'Tagesbasis',
    description: 'Die kcal eines Tages ohne Training, vor dem Ziel.',
    from: 'Basis aus',
    formula: 'Grundumsatz × PAL',
    adaptive: 'übernommene Schätzung',
    acceptedTdee: 'Übernommener Gesamtumsatz (kcal)',
    acceptedTdeeHint: 'Dein Anteil an seiner üblichen Aktivität wird abgezogen. Leer: Grundumsatz × PAL',
  },
  appliesFrom: 'Gilt ab',
  appliesFromHint: 'Frühere Tage behalten ihre bisherigen Einstellungen.',
  currentFrom: (date) => sentence(`Die aktuellen Einstellungen gelten ab ${date}`),
  savedFrom: (date) => sentence(`Gespeichert. Gilt ab ${date}`),
  chooseToSave: 'Wähle Geschlecht und Ziel, um zu speichern.',

  adaptive: {
    title: 'Adaptive Schätzung',
    description:
      'Dein tatsächlicher täglicher Energieverbrauch (Gesamtumsatz) aus den letzten 28 Tagen (bis gestern): was du an den als vollständig markierten Tagen gegessen hast und der Trend deines 7-Tage-Gewichts. Deine übliche Aktivität steckt schon darin, darum wird dein Anteil daran von deiner Basis abgezogen, während die Aktivitäten jedes Tages obendrauf kommen. Dein Ziel ändert sie nie von selbst.',
    accepted: (kcal) => `Ab heute ist deine Basis ${kcal} kcal.`,
    backToFormula: 'Ab heute ist deine Basis wieder Grundumsatz × PAL.',
    noEstimate: 'Noch keine Schätzung.',
    estimated: 'geschätzter Gesamtumsatz',
    asBase: 'Als deine Basis:',
    activityOff: (percent, kcal) => `(− ${percent} % von Ø ${kcal} kcal Aktivität)`,
    eaten: (kcal, perWeek, unit, complete, days) =>
      `Ø ${kcal} kcal gegessen, Gewicht ${perWeek} ${unit} / Woche · ${complete} von ${days} Tagen vollständig`,
    baseNow: 'Deine Basis jetzt:',
    inUseAdaptive: 'übernommene Schätzung',
    inUseFormula: 'Grundumsatz × PAL',
    formulaBase: (kcal) => `; Formel ${kcal}`,
    useEstimate: 'Diese Schätzung übernehmen',
    useFormula: 'Zurück zur Formel',
  },

  meals: {
    title: 'Mahlzeiten',
    description: 'Die vier Mahlzeiten eines Tages. Ein leerer Name setzt den Standardnamen zurück.',
    form: 'Namen der Mahlzeiten',
    name: (n) => `Name der Mahlzeit ${n}`,
    save: 'Namen speichern',
  },

  reminders: {
    title: 'Erinnerungen',
    description:
      'Push-Nachrichten über ntfy (abonniere das Thema in der ntfy-App): kein Wiegen bis zu einer Uhrzeit, nichts eingetragen bis zu einer Uhrzeit und Supplements nicht genommen bis zur Uhrzeit ihrer Tageszeit (pro Zeit unter Mehr → Supplements einstellbar, bei einer Mahlzeit auch 30 Minuten nach dem Eintragen). Höchstens eine von jeder Art pro Tag.',
    on: 'Erinnerungen an',
    server: 'ntfy-Server',
    serverDefault: (url) => `Leer: ${url} (auf dem Server eingestellt).`,
    topic: 'Thema',
    weighInBy: 'Kein Wiegen bis',
    loggedBy: 'Nichts eingetragen bis',
    emptyTime: 'Ohne Uhrzeit ist diese Erinnerung aus. Ein als vollständig markierter Tag zählt als eingetragen.',
    save: 'Erinnerungen speichern',
    test: 'Testnachricht senden',
    testSent: 'Testnachricht gesendet. Sie sollte jetzt auf dem Handy sein.',
  },
}
