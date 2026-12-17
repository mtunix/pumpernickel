// Signing in and the account (signin/, account.ts): the pages outside the app (signing in, the admin's setup link, a
// sign-in link from the command line); More → Account and signing out (MorePage.tsx, AccountPage.tsx).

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
  /** /invite?token=…: an admin's invite (More → Users): a new account. */
  invite: {
    title: 'Join Pumpernickel',
    description: (admin: boolean): string =>
      admin
        ? 'You are invited as an admin. Choose your username and password: your data here is your own, nobody else sees it.'
        : 'You are invited. Choose your username and password: your data here is your own, nobody else sees it.',
    submit: 'Create my account',
    /** The invite doesn't work (unknown, used, expired). */
    newLink: 'Each invite works once, for 7 days. Ask whoever sent it for a new one.',
  },
  /** /reset?token=…: an admin's reset link for a person (More → Users). */
  reset: {
    title: 'Set a new password',
    description: (name: string, username: string) =>
      `For ${name} (${username}). Then you are signed in here, and signed out on every other device.`,
    submit: 'Set the password and sign in',
    /** The link doesn't work (unknown, used, expired, or the account was disabled). */
    newLink: 'Each reset link works once, for 24 hours. Ask your admin for a new one.',
  },
  /** More: the person signed in (opens More → Account), and signing out. */
  more: {
    signedInAs: 'Signed in as',
    admin: 'Admin',
  },
  signOut: {
    button: 'Sign out',
    title: 'Sign out on this device?',
    /** Nothing waiting to be sent. */
    text: "Your data on this device is deleted from it; it stays on the server. Next time, sign in with your username and password.",
    /** Changes waiting (or refused) that would be lost. */
    waiting: (n: number) =>
      `${n === 1 ? '1 change was' : `${n} changes were`} not sent yet. Signing out now deletes ${n === 1 ? 'it' : 'them'} from this device: ${n === 1 ? 'it is' : 'they are'} lost. With a connection, wait until ${n === 1 ? 'it is' : 'they are'} sent.`,
    confirm: 'Sign out',
    confirmAnyway: 'Sign out anyway',
    keep: 'Stay signed in',
    offline: "You're offline. Signing out needs a connection.",
  },
  /** More → Account. */
  password: {
    title: 'Password',
    description: 'A new password signs you out on your other devices.',
    current: 'Current password',
    currentHint: 'Leave it empty if you have no password yet, or just signed in with a link.',
    submit: 'Change password',
    /** signedOut: the other devices signed out. */
    changed: (signedOut: number) =>
      signedOut === 0
        ? 'Password changed.'
        : `Password changed. Signed out on ${signedOut === 1 ? '1 other device' : `${signedOut} other devices`}.`,
  },
  /** More → Account: the name the app shows. */
  name: {
    title: 'Name',
    description: 'How the app shows you (also in the admin’s list of people). Your username stays as it is.',
    label: 'Name to show',
    submit: 'Save name',
    saved: 'Name saved.',
  },
  /** More → Account: deleting one's own account (30 days, as when an admin deletes it). */
  delete: {
    title: 'Delete my account',
    description:
      'You are signed out on every device and can’t sign in any more. After 30 days your account and all your data are removed for good; until then an admin can undo it. Download your data first if you want to keep it.',
    password: 'Your password',
    passwordHint: 'To be sure it is you. Leave it empty if you have none.',
    button: 'Delete my account…',
    confirmTitle: 'Delete your account?',
    confirmText:
      'You are signed out everywhere at once, and your data on this device is deleted from it. In 30 days everything of yours on the server is gone too.',
    confirm: 'Delete my account',
    keep: 'Keep it',
  },
  devices: {
    title: 'Signed-in devices',
    description: 'Where you are signed in. Signing out a device you no longer use (or have lost) ends its session.',
    /** "Firefox on Android"; one of them unknown: the other alone. */
    name: (browser: string | undefined, system: string | undefined) =>
      browser && system ? `${browser} on ${system}` : (browser ?? system ?? ''),
    unknown: 'Unknown device',
    thisDevice: 'This device',
    lastUsed: (when: string) => `Last used ${when}`,
    signedIn: (when: string) => `signed in ${when}`,
    signOut: 'Sign out',
    signOutNamed: (name: string) => `Sign out ${name}`,
  },
}
