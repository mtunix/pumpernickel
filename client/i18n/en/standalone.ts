// What only the app without a server says: standalone/, and of the client's own pages setup/HomeScreenFirst.tsx and
// data/DeviceCard.tsx. Whoever reads it may never have heard of a server.
export const standalone = {
  /** While the data is being opened (standalone/Cover.tsx); first: at the very first start on this device. */
  starting: {
    first: 'Getting ready on this device. The first time takes a few seconds.',
    again: 'Opening your data…',
  },
  /** The database is another tab's, and that one is asleep. */
  silent: {
    title: 'Another tab has your data',
    text: "Pumpernickel is also open in another tab or window, and that one doesn't answer. Go there once, or close it: then it goes on here by itself.",
  },
  /** In the setup's first step, in Safari on an iPhone or iPad. */
  homeScreen: {
    title: 'First, add Pumpernickel to your home screen',
    why: "Safari deletes what you enter on a website if you don't open it for seven days. An app on the home screen keeps it. It starts empty, so do this before you enter anything.",
    steps: [
      "Tap Safari's Share button. If you don't see it, tap the button with the three dots first.",
      'Choose “Add to Home Screen”, then “Add”.',
      'Open Pumpernickel from the home screen and go on there.',
    ],
  },
  /** More → Data: where the data is. */
  device: {
    title: 'On this device',
    description: 'Everything you enter stays in this browser on this device. There is no copy anywhere else.',
    mayBeCleared:
      'When a device runs out of space, its browser may delete the data of websites. You can ask it to leave yours alone. Some browsers then ask you to allow it.',
    keep: 'Ask the browser to keep it',
    kept: 'The browser keeps your data, also when the device runs out of space.',
    refused: "The browser didn't agree for now. It often does once you use the app more, or have installed it. Your data stays where it is.",
    install: 'Install as an app',
  },
  /** In place of the app when it can't get at its data. */
  cannotStart: {
    title: "Pumpernickel can't start",
    noStorage: 'This window keeps no data. That is so in private windows and in old browsers. Open Pumpernickel in a normal window of an up-to-date browser.',
    held: "Another window of this browser has your data open and doesn't let go of it. Close the other windows of Pumpernickel, then try again.",
    other: "Your data couldn't be opened. Nothing was deleted. Try again; if it stays like this, restart your browser.",
    again: 'Try again',
  },
  /** This page is older than another one that is open, or than what last changed the data. */
  outdated: {
    title: 'Pumpernickel was updated',
    text: 'A newer version is already in use in this browser. Reload this page to go on with it. Nothing is lost.',
    reload: 'Reload',
  },
  /** The food packs (food-data/FoodPacks.tsx): in More → Data, the setup and the food search. */
  foods: {
    description: 'What the food search finds besides your own foods, for one country. It is all kept on this device.',
    step: 'What the food search finds besides your own foods. You can go on while it downloads, and change all of it later under More → Data.',
    generic: 'Generic foods',
    /** "7,140 foods from BLS 4.0, raw and cooked." */
    genericHere: (source: string, count: string) => `${count} foods without a brand, from ${source}.`,
    genericComing: 'The generic foods are on their way.',
    noGeneric: (country: string) => `There are none for ${country}: only Germany and some English-speaking countries have them.`,
    products: (country: string) => `Products in ${country}`,
    productsHere: (count: string, date: string) => `${count} products from Open Food Facts, as of ${date}.`,
    /** size: of the download; room: what it takes on the device ("11 MB", "131 MB"). */
    offer: (count: string, size: string, room: string) =>
      `${count} products from Open Food Facts, to search and scan without a connection: ${size} to download, about ${room} on this device. Making them searchable takes a few minutes.`,
    noProducts: (country: string) => `There are none to download for ${country}. Scanned barcodes are looked up online.`,
    reading: 'Looking for what there is to download…',
    download: (size: string) => `Download ${size}`,
    update: (size: string) => `Update, ${size}`,
    newer: (date: string) => `There is a newer version, as of ${date}.`,
    remove: 'Remove products',
    confirmRemove: (country: string) => `Remove the products in ${country} from this device? What you logged stays, and you can download them again.`,
    confirmSwitch: (to: string, from: string) => `Switch to ${to}? The products in ${from} are removed from this device. What you logged stays.`,
    working: 'Food download',
    steps: { download: 'Downloading', fill: 'Reading the products', index: 'Making them searchable' },
    removing: 'Removing the products',
    meanwhile: 'You can use the app meanwhile, but keep it open.',
    /** Why the last try ended. */
    problems: {
      offline: 'The download could not start: there seems to be no connection.',
      gone: 'The file is not there any more, or not yet. Try again later.',
      cutOff: 'The download was cut off.',
      damaged: 'The download arrived damaged and was thrown away.',
      noRoom: 'There is not enough room on this device for the products.',
      interrupted: 'The app was closed before the products were ready.',
      newer: 'These foods are for a newer version of the app. Reload it, then try again.',
      other: 'Something went wrong while the foods were made ready.',
    },
    stillHere: 'The products from before are still here.',
    /** In the food search. */
    missing:
      'There are no foods for your country on this device. You can download products under More → Data → Food database. Your own foods, barcodes (looked up online) and quick add work without them.',
    notHere: (country: string) => `The products in ${country} are not on this device. Download them under More → Data → Food database.`,
    productsComing: 'The products are being downloaded. You will find them here once they are ready.',
  },
  /** More → About: the packs' own licence. */
  packs: 'The product files this site offers are databases made from it, under the same licence: free to download, use and share.',
  packFiles: 'Files and licences',
}
