// More → About (settings/AboutPage.tsx): licence, source code and the credits for the data. Proper names, licence
// names, citations and source titles stay as they are in every language; only the app's own sentences are translated.

export const about = {
  description:
    'A training log and nutrition tracker. It is free software: you can use, study, change and share it under the GNU Affero General Public License, version 3 or later. It comes without any warranty, and its energy and nutrient figures are estimates, not medical advice.',
  /** The version the server runs, e.g. "Version 0.1.0" or "Version 0.1.0-edge+0748c39". */
  version: (version: string) => `Version ${version}`,
  sourceCode: 'Source code',
  licence: 'Licence: GNU AGPL v3.0',
  thirdParty: 'Open-source software in the app',
  sources: {
    title: 'Data sources',
    description: "The food database is downloaded by this server from the sources below; the app doesn't ship it.",
    /** The same without a server (standalone/). */
    descriptionOnDevice: 'Where the figures for foods and activities come from.',
    /** Heads: "Generic foods: BLS 4.0" (the source's name is put in). */
    genericFoods: (source: string) => `Generic foods: ${source}`,
    products: (source: string) => `Products: ${source}`,
    activities: (source: string) => `Activities: ${source}`,
    bls: 'Licensed under CC BY 4.0. Changed: only energy and seven nutrients per 100 g are kept; traces count as 0, and missing salt is worked out from sodium. Used when the food country is Germany.',
    usda: 'In the public domain (CC0 1.0). Changed: only energy and seven nutrients per 100 g and the household portions are kept; carbohydrate is by difference minus fibre, and salt is worked out from sodium. Used when the food country is the United States, the United Kingdom, Ireland, Canada, Australia or New Zealand.',
    /** The attribution the ODbL asks for. */
    off: 'Contains information from Open Food Facts, which is made available here under the Open Database License (ODbL). Product data © the Open Food Facts contributors.',
    compendium: 'MET values from the 2024 Adult Compendium of Physical Activities, unchanged.',
    publication: 'Publication',
  },
}
