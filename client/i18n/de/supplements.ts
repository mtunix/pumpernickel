import type { Messages } from '../en/index.ts'

/** The stored unit keys shown in German: singular, plural. The others (g, mg, µg, ml) stay as they are. */
const units: Record<string, [string, string]> = {
  capsule: ['Kapsel', 'Kapseln'],
  tablet: ['Tablette', 'Tabletten'],
  drop: ['Tropfen', 'Tropfen'],
  scoop: ['Messlöffel', 'Messlöffel'],
  IU: ['IE', 'IE'],
}

export const supplements: Messages['supplements'] = {
  unit: (unit, amount) => (units[unit] ? units[unit][amount === 1 ? 0 : 1] : unit),

  creatine: {
    water: (weight) => `≈ ${weight} Wasser`,
    full: (water, max) => `Speicher voll · ${water} (von bis zu ${max})`,
    inDays: (n) => (n === 1 ? '1 Tag' : `${n} Tagen`), // "in ~6 Tagen"
    fullIn: (days, dose) => `voll in ~${days} bei ${dose} am Tag`,
    notFullAtDose: 'bei dieser Dosis nicht voll',
    filling: (pct, water, when) => `Speicher ≈ ${pct} % voll · ${water} · ${when}`,
    atBaseline: 'Speicher wieder auf Ausgangsniveau · kein Wasser gebunden',
    backIn: (days) => `in ~${days} wieder auf Ausgangsniveau`,
    notTaken: (pct, water) => `Zuletzt nicht genommen: Speicher ≈ ${pct} % · ${water}`,
  },

  schedules: { daily: 'Jeden Tag', optional: 'Bei Bedarf', training: 'An Trainingstagen', weekdays: 'An Wochentagen' },
  scheduleShort: { optional: 'bei Bedarf', training: 'an Trainingstagen' },

  card: {
    title: 'Supplements',
    allTaken: (n) => `Alle ${n} genommen`,
    progress: (complete, total) => `${complete} von ${total} vollständig`,
    partial: (n) => `${n} teilweise`,
    fold: 'Supplements einklappen',
    show: 'Supplements anzeigen',
    manage: 'Supplements verwalten',
    empty: 'Hake ab, was du jeden Tag nimmst. Kreatin bereinigt außerdem deinen Gewichtstrend um das Wasser, das es bindet.',
    addSupplements: 'Supplements hinzufügen',
    taken: 'Genommen',
    status: { complete: 'genommen', partial: 'teilweise genommen', none: 'nicht genommen' },
    takeBackStep: (name) => `Einen Schritt von ${name} zurücknehmen`,
    takeBack: (name) => `${name} zurücknehmen`,
    otherAmount: (name) => `Andere Menge von ${name}`,
    stores: (name) => `Speicher von ${name}`,
    partly: (taken, dose) => `${taken} von ${dose} · tippe für mehr`,
    more: (amount, dose) => `${amount} (sonst ${dose})`,
    stepped: (dose, step) => `${dose}, ${step} pro Tippen`,
    amountOf: (name, unit) => `Menge von ${name} (${unit})`,
    notTaken: 'Nicht genommen',
    takeAll: 'Alle genommen',
    takeAllAt: (time) => `Alle für ${time} genommen`,
    logged: (time) => `eingetragen ${time}`,
  },

  hints: {
    title: 'Hinweise zur Einnahme',
    apart: (a, b) => `${a} und ${b} konkurrieren bei der Aufnahme: nimm sie zu verschiedenen Zeiten.`,
    withMeal: (name) => `${name} wird mit einer Mahlzeit, die etwas Fett enthält, besser aufgenommen.`,
  },

  reminders: {
    title: 'Erinnerungen',
    description:
      'Eine Push-Nachricht, wenn die Supplements einer Zeit bis dahin nicht genommen sind; bei einer Mahlzeit auch 30 Minuten, nachdem du sie einträgst.',
    remindAt: (time) => `Erinnern um (${time})`,
    off: (settingsPage) => `Erinnerungen sind aus: schalte sie unter ${settingsPage} → Erinnerungen ein.`,
  },

  page: {
    noArchived: 'Keine archivierten Supplements.',
    empty: 'Noch keine Supplements. Füge unten die hinzu, die du nimmst.',
    holdsWater: 'bindet Wasser',
    reminder: (time) => `Erinnerung ${time}`,
    takenOn: (days) => `an ${days} der letzten 28 Tage genommen`,
    fullAndPartly: (full, partly) => `vollständig an ${full}, teilweise an ${partly} der letzten 28 Tage`,
    takenOnDays: (days) => `an ${days} ${days === 1 ? 'Tag' : 'Tagen'} der letzten 28 genommen`,
    takenOnDue: (days, due, training) => `an ${days} von ${due} ${training ? 'Trainingstagen' : 'fälligen Tagen'} der letzten 28 Tage genommen`,
    fullAndPartlyDue: (full, partly, due, training) =>
      `vollständig an ${full}, teilweise an ${partly} von ${due} ${training ? 'Trainingstagen' : 'fälligen Tagen'} der letzten 28 Tage`,
    last: (day) => `zuletzt ${day}`,
    restore: 'Wiederherstellen',
    deleteForGood: 'Endgültig löschen',
    withDays: (n) => (n === 1 ? '(mit 1 Tag)' : `(mit ${n} Tagen)`),
    archivedNote: (creatine) =>
      `Archivierte Supplements verschwinden von Heute; ihre Tage bleiben${creatine ? ' (und zählen weiter für das Kreatin-Wasser)' : ''}.`,
  },

  form: {
    usualDose: 'Übliche Dosis',
    unit: 'Einheit',
    perTap: 'Pro Tippen',
    wholeDose: 'Ganze Dosis',
    when: 'Wann',
    howOften: 'Wie oft',
    weekdays: 'Wochentage',
    hint: 'Pro Tippen: nimm eine Dosis in Schritten (2 Kapseln, 1 pro Tippen); der Tag ist bei der Dosis vollständig, darunter teilweise.',
    holdsWater: 'Bindet Wasser (Kreatin)',
    holdsWaterHint: 'Rechnet das Wasser aus Gewichtstrend, adaptivem Gesamtumsatz und Zielprognose heraus.',
    water: (unit) => `Wasser bei vollen Speichern (${unit})`,
    waterHint: (typical, low, high) =>
      `Meist etwa ${typical} (${low}–${high}). Wenn deine Waage beim Start gesprungen ist, nimm diesen Sprung. Gezählt wird in g.`,
  },

  add: {
    title: 'Supplement hinzufügen',
    description: 'Wähle eins als Vorlage oder gib dein eigenes ein. Proteinpulver gehört ins Tagebuch (es hat kcal).',
    presets: { creatine: 'Kreatin', vitaminD3: 'Vitamin D3', omega3: 'Omega-3', magnesium: 'Magnesium', zinc: 'Zink', calcium: 'Kalzium' },
  },

  history: {
    label: (name) => `Verlauf von ${name}`,
    last8Weeks: 'Letzte 8 Wochen',
    weekdayLetters: ['M', 'D', 'M', 'D', 'F', 'S', 'S'],
    complete: 'vollständig',
    partial: 'teilweise',
    missed: 'verpasst',
    chart: 'Kreatinspeicher (% voll)',
    stores: 'Speicher',
    waterHeld: (perFull, now) => `Gebundenes Wasser ≈ ${perFull} × Speicher: jetzt ≈ ${now}.`,
    day: (day, amount) => `${day}: ${amount}`,
    notTaken: 'nicht genommen',
    notDue: 'nicht fällig',
  },

  period: {
    open: 'Zeitraum eintragen (z. B. bevor du die App genutzt hast)',
    title: 'Zeitraum eintragen',
    from: 'Von',
    to: 'Bis',
    perDay: (unit) => `Pro Tag (${unit})`,
    loadingPhase: 'Eine Ladephase (z. B. 20 g am Tag für 5–7 Tage) ist ein eigener Zeitraum mit eigener Menge.',
    takenEveryDay: 'Jeden Tag genommen',
    clear: 'Diese Tage leeren',
  },

  note: {
    title: 'Wie Kreatin gezählt wird',
    water: (weight) =>
      `Kreatin füllt die Kreatinspeicher der Muskeln, und volle Speicher binden zusätzlich Wasser: bei den meisten etwa ${weight}. Die Waage zeigt es, aber es ist weder Fett noch Muskel.`,
    model:
      'Die App schätzt die Speicher aus den abgehakten Tagen: Ein Tag mit g Gramm füllt 1 − e^(−g/28) von dem, was fehlt (20 g am Tag füllen sie in 5 Tagen, 5 g am Tag in 17 Tagen, 3 g am Tag in 4 Wochen), ein Tag ohne lässt sie um e^(−1/12) zurückgehen (etwa 5 Wochen nach der letzten Dosis wieder auf Ausgangsniveau). Das Wasser an einem Morgen ist das Wasser bei vollen Speichern × die Speicher am Ende des Vortags.',
    weight:
      'Der 7-Tage-Schnitt und die Kalorienziele bleiben beim Gewicht der Waage. Gewichtstrend, Zielprognose und adaptiver Gesamtumsatz nehmen das Gewicht ohne dieses Wasser, so sieht das Auffüllen nicht nach Überschuss aus und das Absetzen nicht nach Defizit. Der Verlauf zeigt dieses Gewicht als gestrichelte Linie.',
  },
}
