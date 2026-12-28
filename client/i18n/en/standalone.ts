// What only the app without a server says: standalone/, and of the client's own pages setup/HomeScreenFirst.tsx,
// data/DeviceCard.tsx and the backup's in data/. Whoever reads it may never have heard of a server.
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
  /** The setup's last step. */
  done: 'What you enter stays in this browser on this device, and nowhere else. Save a backup now and then under More → Data. In a private window, everything is gone once you close it.',
  /** Below that, over the button to install the app. */
  installWhy: 'Installed, Pumpernickel opens like any other app on this device, also without a connection. What you have entered is there too.',
  /** More → Data: where the data is. */
  device: {
    title: 'On this device',
    description:
      "Everything you enter stays in this browser on this device. It can be lost if you clear the browser's data, delete the app or lose the device. The only other copies are the backups you save.",
    mayBeCleared:
      'When a device runs out of space, its browser may delete the data of websites. You can ask it to leave yours alone. Some browsers then ask you to allow it.',
    keep: 'Ask the browser to keep it',
    kept: 'The browser keeps your data, also when the device runs out of space.',
    refused: "The browser didn't agree for now. It often does once you use the app more, or have installed it. Your data stays where it is.",
    install: 'Install as an app',
    /** In Safari on an iPhone or iPad: the way to the home screen, with the two steps of homeScreen between these. */
    safari: {
      why: "Safari deletes what you entered here if you don't open Pumpernickel for seven days. An app on the home screen keeps it, but starts empty. This is how you take your data along:",
      backup: 'Save a backup (below), with “Save to Files”.',
      restore: 'Open Pumpernickel from the home screen, tap “I have a backup” and choose that file.',
    },
  },
  /** In place of the app when it can't get at its data. */
  cannotStart: {
    title: "Pumpernickel can't start",
    notLoaded: "Pumpernickel wasn't loaded completely. Check your internet connection and try again.",
    noStorage: 'This window keeps no data. That is so in private windows and in old browsers. Open Pumpernickel in a normal window of an up-to-date browser.',
    held: "Another window of this browser has your data open and doesn't let go of it. Close the other windows of Pumpernickel, then try again.",
    other: "Your data couldn't be opened. Nothing was deleted. Try again; if it stays like this, restart your browser.",
    again: 'Try again',
    /** Saving the file as it is, then a way back in. */
    copy: 'Save a copy of your data',
    copyHint: 'So that nothing is lost, whatever comes next. Pumpernickel can restore a backup here once the copy is saved.',
    copied: (name: string) => `Copy made: ${name}. Check that the file is there, and keep it: what is in it may still be rescued.`,
    /** Under the way to a restore. */
    startEmpty:
      "No backup? Then Pumpernickel can only start again empty: delete this website's data in your browser's settings, or on an iPhone or iPad the app from the home screen. Keep the copy.",
    noCopy: 'There is nothing here that could be saved.',
    copyFailed: (why: string) => `The copy couldn't be saved. (${why})`,
  },
  /** Over the page (app/LostChanges.tsx): a change the closed page before had left on its way was refused, or failed (standalone/unanswered.ts). */
  leftBehind: {
    title: 'A change was not saved',
    text: (why?: string) => `You made it just before the app was last closed. If you still need it, make it again.${why ? ` (${why})` : ''}`,
    ok: 'OK',
  },
  /** In the setup's first step, when this browser had data before (setup/DataGone.tsx). */
  dataGone: {
    title: 'Your data is no longer here',
    text: "This browser had data of Pumpernickel before, and now it is gone. If you didn't delete it yourself, the browser probably did: that can happen when a device runs low on space. If you have a backup, it brings everything back here.",
  },
  /** This page is older than another one that is open, or than what last changed the data. */
  outdated: {
    title: 'Pumpernickel was updated',
    text: 'A newer version is already in use in this browser. Reload this page to go on with it. Nothing is lost.',
    reload: 'Reload',
  },
  /** Looking a food up online failed: a server's app can't know whose connection it is (diary.ts, barcode.ts), here it is this device's. */
  unreachable: "Open Food Facts can't be reached. Check your internet connection, or try again later.",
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
    /** In the setup, in place of Next, and below it. */
    goOnWithout: 'Go on without products',
    withoutThem:
      'Without them, the search finds no packaged products. You can still scan barcodes with a connection, and download the products later under More → Data.',
    update: (size: string) => `Update, ${size}`,
    newer: (date: string) => `There is a newer version, as of ${date}.`,
    remove: 'Remove products',
    confirmRemove: (country: string) => `Remove the products in ${country} from this device? What you logged stays, and you can download them again.`,
    confirmSwitch: (to: string, from: string) => `Switch to ${to}? The products in ${from} are removed from this device. What you logged stays.`,
    working: 'Food download',
    steps: { download: 'Downloading', fill: 'Reading the products', index: 'Making them searchable' },
    removing: 'Removing the products',
    meanwhile: 'This can take a few minutes. You can use the app meanwhile, but keep it open.',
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
  /** More → Data, the setup and Today: the backup file. */
  backup: {
    title: 'Backup',
    description:
      'A file with everything you entered. Save one now and then, and keep it somewhere else too. It is also the way to another device, browser or web address. The food database is not in it, as you can download that again.',
    last: (date: string) => `Last backup: ${date}.`,
    none: 'No backup yet.',
    newDays: (days: number) => `${days} ${days === 1 ? 'day' : 'days'} logged since.`,
    save: 'Save a backup',
    /** The file is made and waits for a second tap (some browsers want one right before the share sheet). */
    saveFile: 'Save the file',
    /** Whether a download arrived, no browser says. */
    saved: (name: string) => `Backup made: ${name}. Check that the file is there, and keep a copy somewhere else too.`,
    failed: (why: string) => `The backup couldn't be saved. (${why})`,
    /** On Today, once a backup is due. */
    reminder: {
      title: 'Time for a backup',
      never: (days: number) => `You have logged ${days} days, and they are only in this browser.`,
      since: (days: number, date: string) => `You have logged ${days} days since the last one on ${date}, and they are only in this browser.`,
      later: 'Later',
    },
    restore: {
      title: 'Restore a backup',
      description: 'From a file saved here or on another device. You see what is in it before anything changes.',
      /** In the setup. */
      haveOne: 'I have a backup',
      file: 'Backup file (.db)',
      reading: 'Reading…',
      restoring: 'Restoring… Keep this page open.',
      restore: 'Restore',
      inFile: 'In the file',
      here: 'Here now',
      nothing: 'Nothing logged',
      madeAt: (moment: string) => `Made on ${moment}`,
      days: (n: number, count: string) => `${count} ${n === 1 ? 'day' : 'days'}`,
      sets: (n: number, count: string) => `${count} ${n === 1 ? 'set' : 'sets'}`,
      entries: (n: number, count: string) => `${count} diary ${n === 1 ? 'entry' : 'entries'}`,
      weighIns: (n: number, count: string) => `${count} ${n === 1 ? 'weigh-in' : 'weigh-ins'}`,
      newerHere: (date: string) => `What you logged here after ${date} is not in the file and will be gone.`,
      nothingInFile: 'What you logged here is not in the file and will be gone.',
      /** A server's training.db: read by someone who runs one. */
      fromServer:
        "This file is a server's database. If it was copied while the server was running, the newest entries may be missing: check the last day above. A file made with the server's backup command has them all.",
      /** The file has another food country. */
      otherFoods: (to: string, from: string) =>
        `The food search changes to ${to}. Products downloaded for ${from} are removed from this device; you can download those for ${to} under More → Data.`,
      confirmTitle: 'Replace what is here?',
      confirmText: 'Everything here is replaced by what is in the file. To keep what is here, save a backup of it first.',
      unreadable: (why: string) => `The file couldn't be read. (${why})`,
      failed: (why: string) => `The backup couldn't be restored. Your data is as it was. (${why})`,
      refused: {
        notABackup: "This is not a backup of Pumpernickel. A backup's name ends in .db; the JSON and CSV downloads can't be restored.",
        damaged: 'This file is damaged, so it was not restored. Try another copy of it, or an older backup.',
        newer: 'This backup is from a newer version of Pumpernickel. Update the app first: close it everywhere and open it again.',
        older: 'This file is from a very old version of Pumpernickel. Open it with a newer server once, then restore it here.',
        noRoom: (size: string) =>
          `There is not enough room on this device: this needs ${size}. Products downloaded for the food search take the most; you can remove them under More → Data.`,
        people: (people: number) => `This file holds the data of ${people} people. The app without a server is for one, so it can't be restored here.`,
      },
    },
  },
  /** More → Data: the downloads, in place of data.download.description. */
  downloads: 'For a spreadsheet or another program. To get your data back into Pumpernickel you need a backup, not these.',
}
