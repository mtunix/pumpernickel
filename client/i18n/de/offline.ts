import type { Messages } from '../en/index.ts'

export const offline: Messages['offline'] = {
  status: {
    offline: 'Offline – gespeicherte Daten',
    busy: 'Server ausgelastet – gespeicherte Daten',
    waiting: (n) => (n === 1 ? '1 Änderung wartet aufs Senden' : `${n} Änderungen warten aufs Senden`),
    syncing: ' (wird synchronisiert…)',
    notSaved: (label) => `Nicht gespeichert: ${label}`,
    retry: 'Nochmal versuchen',
    discard: 'Änderung verwerfen',
    updateReady: 'Eine neue Version der App ist bereit.',
    reload: 'Neu laden',
  },
  writes: {
    logFood: 'Essen eintragen',
    logCombo: 'Kombi eintragen',
    changeEntry: 'Eintrag ändern',
    deleteEntry: 'Eintrag löschen',
    dayComplete: 'Tag vollständig',
    weighIn: 'Wiegen',
    supplement: 'Supplement',
    waist: 'Taille',
    addActivity: 'Aktivität hinzufügen',
    deleteActivity: 'Aktivität löschen',
    trainingMinutes: 'Trainingsminuten',
    sets: 'Sätze',
    setting: 'Einstellung',
    dayNote: 'Tagesnotiz',
    effort: 'Anstrengung',
    quoted: (name) => `„${name}“`,
    extra: 'Extra',
  },
  errors: {
    requestFailed: (status) => `Anfrage fehlgeschlagen (${status})`,
    anotherSite:
      'Der Server hat das als Anfrage einer anderen Website abgelehnt. Wenn die App über einen Proxy erreicht wird, stimmen vielleicht dessen Adress-Einstellungen nicht (PUBLIC_URL, TRUST_PROXY: siehe README).',
    unreachable: (status) => `Der Server ist nicht erreichbar (${status}).`,
    notLoaded: 'Keine Verbindung, und das wurde hier noch nie geladen.',
    needsConnection: 'Du bist offline. Dafür braucht es eine Verbindung.',
    neverSaved: 'Das ändert einen Eintrag, der nie gespeichert wurde.',
    otherPerson: 'Jemand anderes nutzt die App jetzt.',
  },
}
