import type { Messages } from '../en/index.ts'

export const app: Messages['app'] = {
  tabs: { today: 'Heute', training: 'Training', history: 'Verlauf', more: 'Mehr' },
  mainNav: 'Hauptmenü',
  back: 'Zurück',
  morePages: {
    plan: 'Trainingsplan',
    exercises: 'Übungen',
    foods: 'Lebensmittel',
    profile: 'Profil & Ziele',
    supplements: 'Supplements',
    data: 'Daten',
    settings: 'Einstellungen',
    about: 'Über',
    account: 'Konto',
    users: 'Personen',
  },
  moreDescriptions: {
    plan: 'Der Wochenplan fürs Training',
    exercises: 'Übungen, Muskelgruppen, Aktivität pro Satz',
    foods: 'Deine Lebensmittel, korrigierte Produkte, Rezepte und Kombis',
    profile: 'Körper, Ziel, Makros, Nährwertziele und Mahlzeiten',
    supplements: 'Was du nimmst, Kreatin und sein Wasser, frühere Zeiträume',
    data: 'Daten herunterladen, Import aus OpenNutriTracker, Lebensmitteldatenbank',
    settings: 'Sprache & Format, Einheiten, Farbschema, Pausentimer',
    about: 'Lizenz, Quellcode und Datenquellen',
    account: 'Name, Passwort, angemeldete Geräte, deine Daten',
    users: 'Personen einladen, Passwörter zurücksetzen, Konten',
  },
  moreByProxy: {
    account: 'Name, deine Daten',
    users: 'Konten: sperren, löschen, wiederherstellen',
  },
}
