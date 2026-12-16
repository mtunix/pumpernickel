import type { Messages } from '../en/index.ts'

export const setup: Messages['setup'] = {
  language: {
    label: 'Sprache & Format',
    hint: 'Lässt sich jederzeit unter Mehr → Einstellungen ändern.',
  },
  stepOf: (step, steps) => `Schritt ${step} von ${steps}`,
  skipSetup: 'Einrichtung überspringen',
  skipStep: 'Schritt überspringen',
  welcome: {
    title: 'Willkommen',
    description:
      'Plane dein Training und erfasse es Satz für Satz, und behalte im Blick, was du isst – mit einem Kalorienziel, das sich nach deinem Gewicht richtet. Ein paar Fragen zur Einrichtung; alles lässt sich später unter Mehr ändern.',
    getStarted: 'Los geht’s',
    ont: 'Ich habe Daten aus OpenNutriTracker',
  },
  uses: {
    title: 'Wofür nutzt du es?',
    description: 'Wähle eins oder beides. Das andere bleibt da, nur jetzt nicht eingerichtet.',
    training: 'Training',
    trainingHint: 'Ein Wochenplan, abgehakte Sätze, Volumen pro Muskelgruppe',
    nutrition: 'Ernährung',
    nutritionHint: 'Mahlzeiten, kcal und Makros im Blick aufs Ziel, Gewichtstrend',
  },
  you: {
    title: 'Über dich',
    description: 'Für dein tägliches Kalorienziel (Mifflin-St Jeor). Dein heutiges Gewicht wird dein erstes Wiegen.',
    sex: 'Geschlecht',
    female: 'Weiblich',
    male: 'Männlich',
    birthDate: 'Geburtsdatum',
    heightFt: 'Größe (ft)',
    inches: '(in)',
    heightIn: 'Größe (in)',
    heightCm: 'Größe (cm)',
    weightToday: (unit) => `Gewicht heute (${unit})`,
    activity: 'Aktivität an einem Tag ohne Training',
    activityQuestion: 'An einem Tag ohne Training bist du …',
    levels: {
      sitting: { label: 'Meist im Sitzen', hint: 'Bürojob, wenig zu Fuß' },
      onFeet: { label: 'Oft auf den Beinen', hint: 'Unterrichten, Verkauf, viel zu Fuß' },
      physical: { label: 'Körperlich arbeitend', hint: 'Pflege, Handwerk, Lager' },
      veryPhysical: { label: 'Körperlich schwer arbeitend', hint: 'Bau, Landwirtschaft' },
    },
    goal: 'Ziel',
    cut: 'Abnehmen',
    maintain: 'Halten',
    gain: 'Zunehmen',
    pace: 'Tempo',
    paces: { gently: 'Sanft', steady: 'Stetig', faster: 'Schneller' },
    paceHint: '% des Körpergewichts pro Woche',
  },
  target: {
    title: 'Dein Ziel',
    saved: 'Gespeichert. „Heute“ zeigt dein Kalorienziel.',
    perDay: 'pro Tag, vor Training und anderer Aktivität (die kommen am jeweiligen Tag dazu).',
    changeLater: 'Ändern kannst du alles unter Mehr → Profil & Ziele.',
  },
  training: {
    title: 'Dein Training',
    description:
      'Starte mit einem Plan und passe ihn an, wie du willst: Sätze und Wiederholungen sind Spannen, die Übungen ganz normale.',
    addedTitle: 'Dein Plan',
    added: (name, exercises, entries, groups) =>
      `${name}: ${exercises} Übungen und ${entries} Plan-Einträge hinzugefügt${groups > 0 ? `, dazu ${groups} Muskelgruppen` : ''}. Ändern kannst du ihn unter Mehr → Trainingsplan, Übungen hinzufügen unter Mehr → Übungen.`,
  },
  food: {
    title: 'Lebensmitteldaten',
    description: 'Was die Lebensmittelsuche außer deinen eigenen Lebensmitteln findet.',
    offline: 'Für den Stand der Lebensmitteldaten braucht es eine Verbindung.',
    running:
      'Du kannst weitermachen: Der Import läuft auf dem Server weiter, und die Suche findet die neuen Lebensmittel, sobald er fertig ist.',
    notRunning: (size) =>
      `Der Import lädt etwa ${size} GB herunter und aktualisiert sich dann monatlich. Das Lebensmittel-Land stellst du unter Mehr → Daten → Lebensmitteldatenbank ein.`,
  },
  foodData: {
    missing:
      'Noch keine Lebensmitteldaten: Allgemeine Lebensmittel und Produkte kommen mit dem Lebensmittel-Import (etwa 10 Minuten, Mehr → Daten → Lebensmitteldatenbank). Bis dahin funktionieren deine eigenen Lebensmittel, Barcodes (online nachgeschlagen) und der Schnelleintrag.',
    there: (foods, imported) =>
      `Die Lebensmitteldaten sind da: ${foods} Lebensmittel und Produkte${imported ? `, importiert am ${imported}` : ''}.`,
  },
  done: {
    title: 'Alles bereit',
    description: 'Alles, was du eingerichtet hast, findest du unter Mehr und kannst es dort ändern.',
    firstSet: 'Ersten Satz erfassen',
    firstMeal: 'Erste Mahlzeit erfassen',
  },
  starter: {
    label: 'Plan-Vorlage',
    noDays: 'Noch keine Tage',
    library: 'Auch die Übungsbibliothek hinzufügen',
    libraryHint: (n) =>
      `${n} gängige Übungen, um später daraus zu wählen. Ohne sie bleiben sie einen Tipp entfernt unter Übungen → Aus der Bibliothek.`,
    addGroups: 'Muskelgruppen hinzufügen',
    use: 'Diesen Plan nehmen',
    week: (name) => `Woche von ${name}`,
  },
  library: {
    title: 'Aus der Bibliothek hinzufügen',
    description:
      'Gängige Übungen mit ihren Muskelgruppen und wie ihre Sätze erfasst werden. Ein Tipp fügt eine hinzu; ändern kannst du sie unter Übungen wie jede andere.',
    find: 'Übung suchen',
    group: 'Muskelgruppe',
    all: 'Alle',
    added: (name) => `${name}, hinzugefügt`,
    add: (name) => `${name} hinzufügen`,
    none: 'Keine Übung in der Bibliothek passt.',
  },
}
