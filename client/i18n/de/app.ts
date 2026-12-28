import type { Messages } from '../en/index.ts'

export const app: Messages['app'] = {
  tabs: { today: 'Heute', training: 'Training', history: 'Verlauf', more: 'Mehr' },
  mainNav: 'Hauptmenü',
  back: 'Zurück',
  morePages: {
    plan: 'Trainingsplan',
    skills: 'Skills',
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
  moreGroups: { training: 'Training', body: 'Ernährung & Körper', app: 'App' },
  moreDescriptions: {
    plan: 'Der Wochenplan fürs Training',
    skills: 'Front Lever, Handstand: Schritt für Schritt',
    exercises: 'Mit Muskelgruppen, Bändern und Hallen',
    foods: 'Deine Lebensmittel, Rezepte und Kombis',
    profile: 'Körper, Ziel, Makros und Nährwertgrenzen',
    supplements: 'Was du wann nimmst, Kreatin',
    data: 'Herunterladen, Import, Lebensmittel',
    settings: 'Sprache, Einheiten, Erinnerungen …',
    about: 'Lizenz, Quellcode und Datenquellen',
    account: 'Name, Passwort, angemeldete Geräte, deine Daten',
    users: 'Personen einladen, Passwörter zurücksetzen, Konten',
  },
  moreOnDevice: {
    data: 'Wo deine Daten sind, Backup',
    settings: 'Sprache, Einheiten, Farben, Pausentimer …',
  },
  moreByProxy: {
    account: 'Name, deine Daten',
    users: 'Konten: sperren, löschen, wiederherstellen',
  },
}
