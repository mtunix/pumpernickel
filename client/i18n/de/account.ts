import type { Messages } from '../en/index.ts'

export const account: Messages['account'] = {
  offline: 'Keine Verbindung zum Server. Zum Anmelden braucht es eine.',
  newPassword: 'Neues Passwort',
  newPasswordAgain: 'Neues Passwort wiederholen',
  passwordHint: 'Mindestens 10 Zeichen. Ein paar Wörter hintereinander merkt man sich leicht.',
  passwordsDiffer: 'Die beiden neuen Passwörter sind nicht gleich.',
  openApp: 'App öffnen',
  signIn: {
    title: 'Anmelden',
    username: 'Benutzername',
    password: 'Passwort',
    submit: 'Anmelden',
    forgot: 'Passwort vergessen? Lass dir von deinem Admin einen Link zum Zurücksetzen geben.',
    ended: (name) => `${name}, du wurdest auf diesem Gerät abgemeldet. Melde dich wieder an, um weiterzumachen: Deine hier wartenden Änderungen werden dann gesendet.`,
    retry: 'Nochmal versuchen',
    setupPending:
      'Dieser Server ist noch nicht eingerichtet. Öffne den Einrichtungslink aus dem Log des Servers (bei jedem Start wird ein neuer ausgegeben), um Benutzername und Passwort des Admins festzulegen.',
    passwordOff: 'Die Anmeldung mit Passwort ist auf diesem Server ausgeschaltet.',
  },
  setup: {
    title: 'Admin einrichten',
    description:
      'Leg Benutzername und Passwort des Admins dieses Servers fest: deine. Die Daten, die schon hier sind, gehören dann dir.',
    usernameHint: "Kleinbuchstaben a–z, Ziffern, '.', '_' und '-'.",
    displayName: 'Angezeigter Name',
    displayNameHint: 'Wie die App dich nennt, z. B. dein Vorname.',
    submit: 'Einrichten und anmelden',
    newLink: 'Ein Neustart des Servers gibt einen neuen Einrichtungslink in seinem Log aus (solange kein Admin ein Passwort hat).',
  },
  link: {
    title: 'Mit einem Link anmelden',
    signingIn: 'Anmeldung läuft…',
    signedIn: (name, username) => `Angemeldet als ${name} (${username}).`,
    setPassword: 'Passwort festlegen',
    setPasswordHint: 'In den nächsten 15 Minuten wird dein aktuelles Passwort nicht gebraucht: Leg jetzt ein neues fest, damit du dich nächstes Mal damit anmelden kannst.',
    passwordSet: 'Passwort festgelegt. Auf anderen Geräten, auf denen du angemeldet warst, bist du jetzt abgemeldet.',
    notNow: 'Nicht jetzt',
    newLink: 'Jeder Link funktioniert einmal, 15 Minuten lang. Der Admin des Servers erstellt einen neuen mit: node server/cli.ts login-link <benutzername>',
  },
}
