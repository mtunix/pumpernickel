// What only the app without a server says (standalone/).
export const standalone = {
  /** In place of the app when it can't get at its data. */
  cannotStart: {
    title: "Pumpernickel can't start",
    noStorage: 'This window keeps no data. That is so in private windows and in old browsers. Open Pumpernickel in a normal window of an up-to-date browser.',
    held: 'Pumpernickel is already open in another tab or window. Close it there, then try again.',
    other: "Your data couldn't be opened. Nothing was deleted. Try again; if it stays like this, restart your browser.",
    again: 'Try again',
  },
}
