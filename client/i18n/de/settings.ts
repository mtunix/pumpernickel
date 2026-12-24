import type { Messages } from '../en/index.ts'

export const settings: Messages['settings'] = {
  language: {
    title: 'Sprache & Format',
    description:
      'Die Sprache der App und wie Zahlen, Daten und Uhrzeiten geschrieben werden. Automatisch folgt dem Browser. Deine eigenen Einträge, Lebensmittelnamen und Aktivitätsbeschreibungen bleiben, wie sie sind.',
    auto: 'Automatisch (Browser)',
  },
  units: {
    title: 'Einheiten',
    description:
      'Wie Gewichte, Größen und Mengen angezeigt und eingegeben werden. Gespeichert wird immer gleich, du kannst also jederzeit wechseln; kcal bleiben kcal.',
    metric: 'Metrisch',
    imperial: 'Imperial',
    imperialNote:
      'Imperial: Körpergewicht und Trainingsgewichte in lb, Größe in Fuß und Zoll, Taille und Hals in Zoll, Makros in g pro lb und Lebensmittelmengen in oz (fl oz bei Getränken; g und ml gehen weiterhin). Nährwerte bleiben pro 100 g.',
  },
  theme: {
    title: 'Farbschema',
    description: 'Die Farben der App. Hell oder dunkel folgt deinem Handy.',
  },
  restTimer: {
    title: 'Pausentimer',
    description:
      'Zählt nach jedem Satz, den du im Training einträgst, deine Pause herunter. Ihre Länge ist die der Übung (Mehr → Übungen), sonst die im Plan („3 min rest“), sonst 2:00.',
    off: { label: 'Aus' },
    silent: { label: 'Lautlos', hint: 'Vibriert am Ende, wenn das Handy es kann' },
    sound: { label: 'Mit Ton', hint: 'Piept in den letzten 3 Sekunden und am Ende und vibriert' },
    note: 'Bei ausgeschaltetem Bildschirm oder mit einer anderen App davor kann das Handy das Signal verzögern oder weglassen. Die Restzeit stimmt trotzdem.',
  },
}
