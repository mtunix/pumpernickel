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
}
