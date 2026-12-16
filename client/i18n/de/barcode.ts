import type { Messages } from '../en/index.ts'

export const barcode: Messages['barcode'] = {
  title: 'Barcode scannen',
  hold: 'Halte den Barcode in den Rahmen.',
  camera: 'Kamera',
  torchOn: 'Taschenlampe an',
  torchOff: 'Taschenlampe aus',
  cameraDenied:
    'Der Zugriff auf die Kamera wurde verweigert. Erlaube die Kamera für diese Seite in den Browser-Einstellungen oder gib den Barcode unten ein.',
  noCamera: 'Keine Kamera gefunden. Gib den Barcode unten ein.',
  cameraBusy: 'Die Kamera ist belegt (eine andere App nutzt sie). Schließ diese App und versuch es nochmal.',
  needsHttps: 'Dieser Browser kann die Kamera hier nicht nutzen (dafür braucht es HTTPS). Gib den Barcode unten ein.',
  couldNotStart: 'Der Barcode-Leser konnte nicht starten. Gib den Barcode unten ein.',
  typeBarcode: 'Barcode eingeben',
  field: 'Barcode',
  placeholder: 'oder Barcode eingeben',
  digits: 'Ein Barcode hat 4 bis 14 Ziffern.',
  lookUp: 'Suchen',
  scan: 'Scannen',
  lookingUp: (code) => `Suche ${code}…`,
  retry: 'Nochmal',
  createFood: 'Lebensmittel anlegen',
  scanAgain: 'Neu scannen',
  notFound: 'Nicht gefunden – leg es an. Der Barcode ist schon eingetragen.',
  notInFoods: 'Weder in deinen Lebensmitteln noch in der Lebensmitteldatenbank.',
  liveErrors: {
    rateLimited: 'Open Food Facts erlaubt nur wenige Abfragen pro Minute. Versuch es in einer Minute nochmal.',
    timeout: 'Open Food Facts hat nicht rechtzeitig geantwortet. Versuch es nochmal.',
    unavailable: 'Open Food Facts ist gerade nicht erreichbar. Versuch es später nochmal.',
  },
  failed: (status) => `Die Suche ist fehlgeschlagen (${status}). Versuch es nochmal.`,
  offline: 'Offline: Dieser Barcode gehört zu keinem deiner Lebensmittel. Die Lebensmitteldatenbank braucht eine Verbindung.',
}
