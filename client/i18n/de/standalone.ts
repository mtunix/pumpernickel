import type { Messages } from '../en/index.ts'

export const standalone: Messages['standalone'] = {
  starting: {
    first: 'Wird auf diesem Gerät eingerichtet. Das dauert beim ersten Mal ein paar Sekunden.',
    again: 'Deine Daten werden geöffnet …',
  },
  silent: {
    title: 'Ein anderer Tab hat deine Daten',
    text: 'Pumpernickel ist auch in einem anderen Tab oder Fenster offen, und der antwortet nicht. Öffne ihn kurz oder schließe ihn: Dann geht es hier von selbst weiter.',
  },
  homeScreen: {
    title: 'Leg Pumpernickel zuerst auf den Home-Bildschirm',
    why: 'Safari löscht, was du auf einer Website eingibst, wenn du sie sieben Tage lang nicht öffnest. Eine App auf dem Home-Bildschirm behält es. Sie fängt leer an, also mach das, bevor du etwas eingibst.',
    steps: [
      'Tippe in Safari auf „Teilen“. Wenn du es nicht siehst, tippe zuerst auf den Knopf mit den drei Punkten.',
      'Wähle „Zum Home-Bildschirm“, dann „Hinzufügen“.',
      'Öffne Pumpernickel vom Home-Bildschirm und mach dort weiter.',
    ],
  },
  device: {
    title: 'Auf diesem Gerät',
    description: 'Alles, was du eingibst, bleibt in diesem Browser auf diesem Gerät. Eine Kopie gibt es sonst nirgends.',
    mayBeCleared:
      'Wenn auf einem Gerät der Platz ausgeht, löscht der Browser manchmal die Daten von Websites. Du kannst ihn bitten, deine zu behalten. Manche Browser fragen dich dann, ob das erlaubt ist.',
    keep: 'Browser bitten, sie zu behalten',
    kept: 'Der Browser behält deine Daten, auch wenn der Platz ausgeht.',
    refused: 'Der Browser hat vorerst nicht zugestimmt. Oft tut er es, wenn du die App öfter benutzt oder installiert hast. Deine Daten bleiben, wo sie sind.',
    install: 'Als App installieren',
  },
  cannotStart: {
    title: 'Pumpernickel startet nicht',
    noStorage:
      'Dieses Fenster speichert keine Daten. Das ist in privaten Fenstern und alten Browsern so. Öffne Pumpernickel in einem normalen Fenster eines aktuellen Browsers.',
    held: 'Ein anderes Fenster dieses Browsers hat deine Daten offen und gibt sie nicht frei. Schließe die anderen Fenster von Pumpernickel und versuche es noch einmal.',
    other: 'Deine Daten ließen sich nicht öffnen. Gelöscht wurde nichts. Versuche es noch einmal; bleibt es so, starte den Browser neu.',
    again: 'Noch einmal versuchen',
  },
  outdated: {
    title: 'Pumpernickel wurde aktualisiert',
    text: 'In diesem Browser läuft schon eine neuere Version. Lade diese Seite neu, um damit weiterzumachen. Es geht nichts verloren.',
    reload: 'Neu laden',
  },
}
