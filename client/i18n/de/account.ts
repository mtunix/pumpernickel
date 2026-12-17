import type { Messages } from '../en/index.ts'

export const account: Messages['account'] = {
  offline: 'Keine Verbindung zum Server. Zum Anmelden braucht es eine.',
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
}
