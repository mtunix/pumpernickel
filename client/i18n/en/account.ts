// Signing in and the account (signin/, account.ts): the pages outside the app (signing in, the admin's setup link, a
// sign-in link from the command line).

export const account = {
  /** No connection while signing in (or loading what the sign-in page offers). */
  offline: 'No connection to the server. Signing in needs one.',
  newPassword: 'New password',
  newPasswordAgain: 'New password again',
  /** The server's rule (server/auth/passwords.ts). */
  passwordHint: 'At least 10 characters. A few words in a row are easy to remember.',
  passwordsDiffer: 'The two new passwords are not the same.',
  openApp: 'Open the app',
  signIn: {
    title: 'Sign in',
    username: 'Username',
    password: 'Password',
    submit: 'Sign in',
    /** No "forgot password" on the page: a new password is set with a link from the admin. */
    forgot: 'Forgot your password? Ask your admin for a reset link.',
    /** The person's session ended (or they signed out on another device) while the app was open. */
    ended: (name: string) =>
      `${name}, you have been signed out on this device. Sign in again to go on: your changes waiting here are sent then.`,
    retry: 'Try again',
    /** GET /api/auth/config: setupPending (no admin can sign in yet). */
    setupPending:
      "This server isn't set up yet. Open the setup link from the server's log (a new one is printed at every start) to choose the admin's username and password.",
    /** PASSWORD_LOGIN=false and no other way offered by this version. */
    passwordOff: 'Signing in with a password is switched off on this server.',
  },
  /** /setup/admin?token=…: the admin's setup link from the server's log. */
  setup: {
    title: 'Set up the admin',
    description:
      'Choose the username and password of the admin of this server: you. The data already here becomes yours.',
    usernameHint: "Lower-case letters a–z, digits, '.', '_' and '-'.",
    displayName: 'Name to show',
    displayNameHint: 'How the app greets you, e.g. your first name.',
    submit: 'Set up and sign in',
    /** The link doesn't work (unknown, used, expired). */
    newLink: "A restart of the server prints a new setup link in its log (as long as no admin has a password).",
  },
  /** /login/link?token=…: a sign-in link from the command line (node server/cli.ts login-link <username>). */
  link: {
    title: 'Sign in with a link',
    signingIn: 'Signing in…',
    signedIn: (name: string, username: string) => `Signed in as ${name} (${username}).`,
    setPassword: 'Set a password',
    setPasswordHint: 'For the next 15 minutes your current password is not needed: set a new one now, so you can sign in with it next time.',
    passwordSet: 'Password set. Other devices you were signed in on are signed out.',
    notNow: 'Not now',
    /** The link doesn't work (unknown, used, expired). */
    newLink: 'Each link works once, for 15 minutes. The admin of the server makes a new one with: node server/cli.ts login-link <username>',
  },
}
