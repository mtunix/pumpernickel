import type { Messages } from '../en/index.ts'

export const standalone: Messages['standalone'] = {
  cannotStart: {
    title: 'Pumpernickel startet nicht',
    noStorage:
      'Dieses Fenster speichert keine Daten. Das ist in privaten Fenstern und alten Browsern so. Öffne Pumpernickel in einem normalen Fenster eines aktuellen Browsers.',
    held: 'Pumpernickel ist schon in einem anderen Tab oder Fenster offen. Schließe es dort und versuche es noch einmal.',
    other: 'Deine Daten ließen sich nicht öffnen. Gelöscht wurde nichts. Versuche es noch einmal; bleibt es so, starte den Browser neu.',
    again: 'Noch einmal versuchen',
  },
}
