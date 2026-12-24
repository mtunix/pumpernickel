// The sync status under the header (app/SyncStatus.tsx), the names of the changes that can wait for a connection
// (offline/writes.ts), and the client's own messages when there is no connection (common/api.ts, offline/).

export const offline = {
  status: {
    offline: 'Offline — showing saved data',
    /** The server is there but asked to wait (rate limit, 429), so a page shows its saved copy. */
    busy: 'Server busy — showing saved data',
    waiting: (n: number) => `${n} ${n === 1 ? 'change' : 'changes'} waiting to sync`,
    /** After waiting, while sending. */
    syncing: ' (syncing…)',
    /** A change the server refused: "Not saved: Log food · “Skyr” · 2026-11-10". */
    notSaved: (label: string) => `Not saved: ${label}`,
    retry: 'Retry',
    discard: 'Discard change',
    updateReady: 'A new version of the app is ready.',
    reload: 'Reload',
  },
  /** What the status bar calls a waiting change (writes.ts). */
  writes: {
    logFood: 'Log food',
    logCombo: 'Log combo',
    changeEntry: 'Change entry',
    deleteEntry: 'Delete entry',
    dayComplete: 'Day complete',
    weighIn: 'Weigh-in',
    supplement: 'Supplement',
    waist: 'Waist',
    addActivity: 'Add activity',
    deleteActivity: 'Delete activity',
    trainingMinutes: 'Training minutes',
    sets: 'Sets',
    climbs: 'Boulders',
    setting: 'Setting',
    dayNote: 'Day note',
    effort: 'Effort',
    /** A name in the label, quoted. */
    quoted: (name: string) => `“${name}”`,
    /** An extra exercise added offline whose name isn't known. */
    extra: 'Extra',
  },
  errors: {
    /** The server answered with an error but no message. */
    requestFailed: (status: number) => `Request failed (${status})`,
    unreachable: (status: number) => `The server is not reachable (${status}).`,
    /** The server refused a change of the app as another site's (a proxy in front changing the address). */
    anotherSite:
      'The server refused this as coming from another site. If the app is reached through a proxy, its address settings may be off (PUBLIC_URL, TRUST_PROXY: see the README).',
    notLoaded: "No connection, and this wasn't loaded before.",
    needsConnection: "You're offline. This needs a connection.",
    /** A queued change to an entry made offline whose own creation was discarded. */
    neverSaved: 'It changes an entry that was never saved.',
    /** An answer or a change of the person who used the app before a switch (accounts/account.ts): dropped. */
    otherPerson: 'Someone else is using the app now.',
  },
}
