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
  invite: {
    title: 'Bei Pumpernickel mitmachen',
    description: (admin) =>
      admin
        ? 'Du bist als Admin eingeladen. Wähl deinen Benutzernamen und dein Passwort: Deine Daten hier gehören dir, niemand sonst sieht sie.'
        : 'Du bist eingeladen. Wähl deinen Benutzernamen und dein Passwort: Deine Daten hier gehören dir, niemand sonst sieht sie.',
    submit: 'Mein Konto anlegen',
    newLink: 'Jede Einladung funktioniert einmal, 7 Tage lang. Lass dir von der Person, die sie geschickt hat, eine neue geben.',
  },
  reset: {
    title: 'Neues Passwort setzen',
    description: (name, username) => `Für ${name} (${username}). Danach bist du hier angemeldet und auf allen anderen Geräten abgemeldet.`,
    submit: 'Passwort setzen und anmelden',
    newLink: 'Jeder Link zum Zurücksetzen funktioniert einmal, 24 Stunden lang. Lass dir von deinem Admin einen neuen geben.',
  },
  more: {
    signedInAs: 'Angemeldet als',
    admin: 'Admin',
  },
  signOut: {
    button: 'Abmelden',
    title: 'Auf diesem Gerät abmelden?',
    text: 'Deine Daten auf diesem Gerät werden von ihm gelöscht; auf dem Server bleiben sie. Nächstes Mal meldest du dich mit Benutzername und Passwort an.',
    waiting: (n) =>
      `${n === 1 ? '1 Änderung wurde' : `${n} Änderungen wurden`} noch nicht gesendet. Wenn du dich jetzt abmeldest, ${n === 1 ? 'wird sie' : 'werden sie'} von diesem Gerät gelöscht und ${n === 1 ? 'ist' : 'sind'} verloren. Mit Verbindung: warte, bis ${n === 1 ? 'sie gesendet ist' : 'sie gesendet sind'}.`,
    confirm: 'Abmelden',
    confirmAnyway: 'Trotzdem abmelden',
    keep: 'Angemeldet bleiben',
    offline: 'Du bist offline. Zum Abmelden braucht es eine Verbindung.',
  },
  password: {
    title: 'Passwort',
    description: 'Ein neues Passwort meldet dich auf deinen anderen Geräten ab.',
    current: 'Aktuelles Passwort',
    currentHint: 'Lass es leer, wenn du noch kein Passwort hast oder dich gerade mit einem Link angemeldet hast.',
    submit: 'Passwort ändern',
    changed: (signedOut) =>
      signedOut === 0
        ? 'Passwort geändert.'
        : `Passwort geändert. Auf ${signedOut === 1 ? '1 anderen Gerät' : `${signedOut} anderen Geräten`} abgemeldet.`,
  },
  name: {
    title: 'Name',
    description: 'Wie die App dich zeigt (auch in der Personenliste des Admins). Dein Benutzername bleibt, wie er ist.',
    label: 'Name zum Anzeigen',
    submit: 'Name speichern',
    saved: 'Name gespeichert.',
  },
  delete: {
    title: 'Mein Konto löschen',
    description:
      'Du wirst auf allen Geräten abgemeldet und kannst dich nicht mehr anmelden. Nach 30 Tagen werden dein Konto und alle deine Daten endgültig entfernt; bis dahin kann ein Admin es rückgängig machen. Lade deine Daten vorher herunter, wenn du sie behalten willst.',
    password: 'Dein Passwort',
    passwordHint: 'Damit klar ist, dass du es bist. Leer lassen, wenn du keins hast.',
    button: 'Mein Konto löschen …',
    confirmTitle: 'Dein Konto löschen?',
    confirmText:
      'Du wirst sofort überall abgemeldet, und deine Daten auf diesem Gerät werden von ihm gelöscht. In 30 Tagen ist auch alles von dir auf dem Server weg.',
    confirm: 'Mein Konto löschen',
    keep: 'Behalten',
  },
  devices: {
    title: 'Angemeldete Geräte',
    description: 'Wo du angemeldet bist. Ein Gerät abzumelden, das du nicht mehr nutzt (oder verloren hast), beendet seine Sitzung.',
    name: (browser, system) => (browser && system ? `${browser} auf ${system}` : (browser ?? system ?? '')),
    unknown: 'Unbekanntes Gerät',
    thisDevice: 'Dieses Gerät',
    lastUsed: (when) => `Zuletzt genutzt ${when}`,
    signedIn: (when) => `angemeldet ${when}`,
    signOut: 'Abmelden',
    signOutNamed: (name) => `${name} abmelden`,
  },
}
