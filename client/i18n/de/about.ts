import type { Messages } from '../en/index.ts'

export const about: Messages['about'] = {
  description:
    'Ein Trainingslog und Ernährungstracker. Die App ist freie Software: Du kannst sie unter der GNU Affero General Public License, Version 3 oder später, nutzen, untersuchen, ändern und weitergeben. Sie kommt ohne jede Gewährleistung, und ihre Energie- und Nährwertangaben sind Schätzungen, keine medizinische Beratung.',
  version: (version) => `Version ${version}`,
  sourceCode: 'Quellcode',
  licence: 'Lizenz: GNU AGPL v3.0',
  thirdParty: 'Open-Source-Software in der App',
  sources: {
    title: 'Datenquellen',
    description: 'Die Lebensmitteldatenbank lädt dieser Server aus den unten genannten Quellen herunter; die App liefert sie nicht mit.',
    descriptionOnDevice: 'Woher die Angaben zu Lebensmitteln und Aktivitäten stammen.',
    genericFoods: (source) => `Allgemeine Lebensmittel: ${source}`,
    products: (source) => `Produkte: ${source}`,
    activities: (source) => `Aktivitäten: ${source}`,
    bls: 'Lizenziert unter CC BY 4.0. Geändert: Nur Energie und sieben Nährwerte pro 100 g werden übernommen; Spuren zählen als 0, und fehlendes Salz wird aus Natrium berechnet. Genutzt, wenn das Lebensmittel-Land Deutschland ist.',
    usda: 'Gemeinfrei (CC0 1.0). Geändert: Nur Energie und sieben Nährwerte pro 100 g und die haushaltsüblichen Portionen werden übernommen; Kohlenhydrate werden als Differenz berechnet, abzüglich Ballaststoffe, und Salz wird aus Natrium berechnet. Genutzt, wenn das Lebensmittel-Land die USA, das Vereinigte Königreich, Irland, Kanada, Australien oder Neuseeland ist.',
    off: 'Enthält Informationen aus Open Food Facts, die hier unter der Open Database License (ODbL) bereitgestellt werden. Produktdaten © die Mitwirkenden von Open Food Facts.',
    compendium: 'MET-Werte aus dem 2024 Adult Compendium of Physical Activities, unverändert.',
    publication: 'Veröffentlichung',
  },
}
