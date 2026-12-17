import type { Messages } from '../en/index.ts'

export const people: Messages['people'] = {
  invite: {
    title: 'Jemanden einladen',
    description: 'Ein Link, mit dem eine neue Person ihr eigenes Konto anlegt. Er funktioniert einmal, 7 Tage lang.',
    role: 'Kommt dazu als',
    member: 'Mitglied',
    memberHint: 'Nutzt die App mit eigenen Daten.',
    admin: 'Admin',
    adminHint: 'Verwaltet auch die Personen hier (nie ihre Daten) und die Lebensmitteldaten.',
    note: 'Für wen (optional)',
    noteHint: 'Nur Admins sehen das, in der Liste der offenen Einladungen.',
    submit: 'Einladungslink erstellen',
  },
  link: {
    label: 'Der Link',
    copy: 'Kopieren',
    copied: 'Kopiert.',
    inviteOnce: 'Nur jetzt sichtbar: Kopier ihn und schick ihn der Person, z. B. im Chat. Er funktioniert einmal, 7 Tage lang.',
    resetOnce: (name) =>
      `Nur jetzt sichtbar: Kopier ihn und schick ihn ${name}. Damit wird einmal ein neues Passwort gesetzt, innerhalb von 24 Stunden; danach ist die Person überall sonst abgemeldet.`,
    done: 'Fertig',
  },
  invites: {
    title: 'Offene Einladungen',
    none: 'Keine offenen Einladungen.',
    line: (role, until, by) => `${role ? `${role} · ` : ''}bis ${until}${by ? ` · von ${by}` : ''}`,
    withdraw: 'Zurückziehen',
    withdrawNamed: (what) => `Einladung ${what} zurückziehen`,
  },
  list: {
    title: 'Personen',
    description: 'Die Konten auf diesem Server. Du siehst ihre Namen und wann sie sich angemeldet haben, nie ihre Daten.',
    you: 'Du',
    admin: 'Admin',
    disabled: 'Gesperrt',
    deleted: 'Gelöscht',
    since: (joined, lastSignIn) => `Dabei seit ${joined} · ${lastSignIn ? `zuletzt angemeldet ${lastSignIn}` : 'nie angemeldet'}`,
    removedOn: (date) => `Die Daten werden am ${date} entfernt, außer du machst das Löschen vorher rückgängig.`,
    actionsOf: (name) => `Aktionen für ${name}`,
  },
  actions: {
    makeAdmin: 'Zum Admin machen',
    makeMember: 'Zum Mitglied machen',
    resetLink: 'Link zum Zurücksetzen',
    disable: 'Sperren',
    enable: 'Entsperren',
    delete: 'Löschen',
    restore: 'Löschen rückgängig machen',
  },
  confirm: {
    makeAdmin: (name) => `${name} zum Admin machen?`,
    makeAdminText: 'Admins verwalten die Personen hier und die Lebensmitteldaten. Die Daten anderer sehen sie nie.',
    makeMember: (name) => `${name} zum Mitglied machen?`,
    makeMemberSelf: 'Dich selbst zum Mitglied machen?',
    makeMemberText: 'Die Person verwaltet dann nicht mehr die Personen hier oder die Lebensmitteldaten.',
    makeMemberSelfText: 'Du verwaltest dann nicht mehr die Personen hier oder die Lebensmitteldaten. Ein anderer Admin kann dich wieder zum Admin machen.',
    disable: (name) => `${name} sperren?`,
    disableText:
      'Die Person wird sofort auf allen Geräten abgemeldet und kann sich nicht anmelden, bis du sie wieder entsperrst. Ihre Daten bleiben, wie sie sind.',
    delete: (name) => `${name} löschen?`,
    deleteText:
      'Die Person wird sofort auf allen Geräten abgemeldet und kann sich nicht mehr anmelden. Nach 30 Tagen werden das Konto und alle Daten endgültig entfernt; bis dahin kannst du es rückgängig machen.',
    cancel: 'Abbrechen',
  },
  proof: {
    password: 'Dein Passwort',
    passwordHint: 'Deine Anmeldung ist mehr als 15 Minuten her, oder seitdem wurde zu dir gewechselt: um sicher zu sein, dass du es bist.',
    signInAgain: 'Deine Anmeldung ist mehr als 15 Minuten her, oder seitdem wurde zu dir gewechselt: Melde dich zuerst nochmal an, dann erstell den Link.',
    submit: 'Link erstellen',
  },
}
