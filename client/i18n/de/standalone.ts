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
  foods: {
    description: 'Was die Lebensmittelsuche außer deinen eigenen Lebensmitteln findet, für ein Land. Alles bleibt auf diesem Gerät.',
    step: 'Was die Lebensmittelsuche außer deinen eigenen Lebensmitteln findet. Du kannst weitermachen, während es lädt, und später alles unter Mehr → Daten ändern.',
    generic: 'Allgemeine Lebensmittel',
    genericHere: (source, count) => `${count} Lebensmittel ohne Marke, aus: ${source}.`,
    genericComing: 'Die allgemeinen Lebensmittel sind unterwegs.',
    noGeneric: (country) => `Für ${country} gibt es keine: Nur Deutschland und einige englischsprachige Länder haben welche.`,
    products: (country) => `Produkte für ${country}`,
    productsHere: (count, date) => `${count} Produkte aus Open Food Facts, Stand ${date}.`,
    offer: (count, size, room) =>
      `${count} Produkte aus Open Food Facts, zum Suchen und Scannen ohne Verbindung: ${size} Download, etwa ${room} auf diesem Gerät. Sie durchsuchbar zu machen, dauert ein paar Minuten.`,
    noProducts: (country) => `Für ${country} gibt es keine zum Herunterladen. Gescannte Barcodes werden online nachgeschlagen.`,
    reading: 'Es wird nachgesehen, was es zum Herunterladen gibt…',
    download: (size) => `${size} herunterladen`,
    update: (size) => `Aktualisieren, ${size}`,
    newer: (date) => `Es gibt eine neuere Version, Stand ${date}.`,
    remove: 'Produkte entfernen',
    confirmRemove: (country) =>
      `Die Produkte für ${country} von diesem Gerät entfernen? Was du eingetragen hast, bleibt, und du kannst sie wieder herunterladen.`,
    confirmSwitch: (to, from) => `Auf ${to} umstellen? Die Produkte für ${from} werden von diesem Gerät entfernt. Was du eingetragen hast, bleibt.`,
    working: 'Lebensmittel-Download',
    steps: { download: 'Wird heruntergeladen', fill: 'Produkte werden eingelesen', index: 'Wird durchsuchbar gemacht' },
    removing: 'Produkte werden entfernt',
    meanwhile: 'Du kannst die App solange benutzen, aber lass sie offen.',
    problems: {
      offline: 'Der Download konnte nicht beginnen: Es scheint keine Verbindung zu geben.',
      gone: 'Die Datei ist nicht mehr oder noch nicht da. Versuche es später noch einmal.',
      cutOff: 'Der Download ist abgebrochen.',
      damaged: 'Der Download kam beschädigt an und wurde verworfen.',
      noRoom: 'Auf diesem Gerät ist nicht genug Platz für die Produkte.',
      interrupted: 'Die App wurde geschlossen, bevor die Produkte fertig waren.',
      newer: 'Diese Lebensmittel sind für eine neuere Version der App. Lade sie neu und versuche es noch einmal.',
      other: 'Beim Vorbereiten der Lebensmittel ist etwas schiefgegangen.',
    },
    stillHere: 'Die Produkte von vorher sind noch da.',
    missing:
      'Auf diesem Gerät sind keine Lebensmittel für dein Land. Produkte kannst du unter Mehr → Daten → Lebensmitteldatenbank herunterladen. Deine eigenen Lebensmittel, Barcodes (online nachgeschlagen) und Schnelleinträge gehen auch ohne.',
    notHere: (country) => `Die Produkte für ${country} sind nicht auf diesem Gerät. Lade sie unter Mehr → Daten → Lebensmitteldatenbank herunter.`,
    productsComing: 'Die Produkte werden heruntergeladen. Sobald sie fertig sind, findest du sie hier.',
  },
  packs:
    'Die Produktdateien, die diese Seite anbietet, sind daraus gemachte Datenbanken unter derselben Lizenz: Du darfst sie frei herunterladen, nutzen und weitergeben.',
  packFiles: 'Dateien und Lizenzen',
}
