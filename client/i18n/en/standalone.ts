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
}
