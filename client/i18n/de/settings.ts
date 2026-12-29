import type { Messages } from '../en/index.ts'

export const settings: Messages['settings'] = {
  language: {
    title: 'Sprache & Format',
    description: 'Auch wie Zahlen, Daten und Uhrzeiten geschrieben werden. Deine Einträge und Lebensmittelnamen bleiben, wie sie sind.',
    auto: 'Automatisch (Browser)',
  },
  units: {
    title: 'Einheiten',
    description: 'Wie Gewichte, Größen und Mengen angezeigt und eingegeben werden. Du kannst jederzeit wechseln: Gespeichert wird immer gleich.',
    metric: 'Metrisch',
    imperial: 'Imperial',
    imperialNote:
      'Körpergewicht und Trainingsgewichte in lb, Größe in Fuß und Zoll, Taille und Hals in Zoll, Makros in g pro lb und Lebensmittelmengen in oz (fl oz bei Getränken; g und ml gehen weiterhin). Nährwerte bleiben pro 100 g.',
  },
  theme: {
    title: 'Farbschema',
    description: 'Die Farben der App. Hell oder dunkel folgt deinem Handy.',
  },
  restTimer: {
    title: 'Pausentimer',
    description: 'Zählt nach jedem Satz, den du im Training einträgst, deine Pause herunter.',
    off: { label: 'Aus' },
    silent: { label: 'Lautlos', hint: 'Vibriert am Ende, wenn das Handy es kann' },
    sound: { label: 'Mit Ton', hint: 'Piept in den letzten 3 Sekunden und am Ende und vibriert' },
    note: 'Er läuft so lange, wie es bei der Übung steht (Mehr → Übungen), sonst im Plan („3 min rest“), sonst 2:00. Bei ausgeschaltetem Bildschirm oder mit einer anderen App davor kann das Handy das Signal verzögern oder weglassen. Die Restzeit stimmt trotzdem.',
  },

  waist: {
    title: 'Taille',
    description: 'Wie oft „Heute“ nach deiner Taille fragt. Das Feld steht dann unter dem Gewicht, bis du gemessen hast.',
    everyWeeks: (weeks) => (weeks === 1 ? 'Jede Woche' : `Alle ${weeks} Wochen`),
    off: { label: 'Aus', hint: 'Nur nach dem Gewicht wird gefragt; was du gemessen hast, bleibt im Verlauf' },
  },

  meals: {
    title: 'Namen der Mahlzeiten',
    description: 'Wie die vier Mahlzeiten eines Tages heißen. Ein leerer Name setzt den Standardnamen zurück.',
    form: 'Namen der Mahlzeiten',
    name: (n) => `Name der Mahlzeit ${n}`,
    save: 'Namen speichern',
  },

  reminders: {
    title: 'Erinnerungen',
    description: 'Push-Nachrichten, wenn du dich bis zu einer Uhrzeit nicht gewogen, nichts eingetragen oder deine Supplements nicht genommen hast.',
    how: 'Sie kommen über ntfy: Abonniere das Thema unten in der ntfy-App. Höchstens eine von jeder Art pro Tag; die Uhrzeiten für Supplements stehen unter Mehr → Supplements.',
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
