// Signing in and the account (accounts/signin/, accounts/account.ts): the pages outside the app (signing in, the
// admin's setup link, a sign-in link from the command line); More → Account and signing out (app/MorePage.tsx,
// accounts/AccountPage.tsx and its cards).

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
    ended: (name: string) => `${name}, you have been signed out on this device. Sign in again to go on: your changes waiting here are sent then.`,
    retry: 'Try again',
    /** GET /api/auth/config: setupPending (no admin can sign in yet). */
    setupPending:
      "This server isn't set up yet. Open the setup link from the server's log (a new one is printed at every start) to choose the admin's username and password.",
    /** PASSWORD_LOGIN=false and no other way offered (or the OIDC provider can't be reached). */
    passwordOff: 'Signing in with a password is switched off on this server.',
  },
  /** Signing in with an OpenID Connect provider (OIDC_NAME: name): the buttons, and what its callback said (?oidc=…). */
  oidc: {
    signIn: (name: string) => `Sign in with ${name}`,
    signUp: (name: string) => `Sign up with ${name}`,
    setUp: (name: string) => `Set up with ${name}`,
    /** Between the password form and the provider's button. */
    or: 'or',
    /** The provider's discovery failed (the server tries again later): the button is off. */
    unavailable: (name: string) => `${name} can't be reached right now. Try again in a while.`,
    /** The invite or the setup link completed with the provider: the username and name come from it. */
    useLogin: (name: string) => `With your ${name} login: your username and name come from it, and you sign in with it.`,
    results: {
      'not-invited': "This login has no account here. Ask your admin for an invite, then sign up with it from the invite's page.",
      failed: 'Signing in with the provider did not work. Try again.',
      cancelled: 'Signing in was cancelled at the provider.',
      unavailable: "The provider can't be reached right now. Try again in a while.",
      disabled: 'This account is disabled. Ask your admin.',
      deleted: 'This account has been deleted: it is removed 30 days after that. Ask your admin if you want it back.',
      taken: 'This login is linked to another account already.',
      already: 'You have a login of this provider linked already: unlink it first.',
      'signed-out': 'You were signed out meanwhile. Sign in, then link your login again.',
      reauth: 'The app was switched to you while linking: sign in again, then link your login.',
      linked: 'Your login is linked: you can sign in with it now.',
      'invite-unknown': 'This invite is not valid. Check that it was copied whole.',
      'invite-used': 'This invite has been used already. Each invite works once.',
      'invite-expired': 'This invite has expired. Ask for a new one.',
      'link-unknown': 'This setup link is not valid.',
      'link-used': 'This setup link has been used already.',
      'link-expired': 'This setup link has expired: a restart of the server prints a new one in its log.',
      'setup-closed': 'The setup is done already. Sign in instead.',
      stale: "The provider didn't ask you to sign in anew, so it can't confirm it is you. Sign out at the provider, then try again.",
      'reauth-other': 'That login is not yours here: sign in again with your own.',
    } as Record<string, string>,
  },
  /** Passkeys (server/auth/passkeys.ts): the buttons of the sign-in pages, and More → Account's card. */
  passkeys: {
    signIn: 'Sign in with a passkey',
    signUp: 'Sign up with a passkey',
    setUp: 'Set up with a passkey',
    /** A reset link: a new passkey instead of a new password. */
    reset: 'Use a passkey instead',
    add: 'Add a passkey',
    /** What a passkey is, next to the buttons that make one. */
    hint: 'Your device or password manager keeps the passkey, and you sign in with your fingerprint, face or screen lock: no password to remember.',
    /** The person closed the browser's passkey dialog (or it timed out): nothing happened, no error. */
    cancelled: 'Cancelled.',
    /** Making a passkey where this device (its authenticator) has one for the person already. */
    exists: 'This device already has a passkey for you.',
    /** Passkeys are on, but this page is at another address than PUBLIC_URL: they work only there. */
    elsewhere: (origin: string) => `Passkeys work at ${origin}.`,
    /** Invite and setup: a passkey needs the two names, no password. */
    namesNeeded: 'Enter a username and a name to show first.',
    /** A new passkey's name when the browser can't be told. */
    defaultName: 'Passkey',
    added: 'Passkey added: you can sign in with it now.',
    card: {
      title: 'Passkeys',
      description: 'Sign in with your fingerprint, face or screen lock instead of a password. A passkey works at this address only.',
      none: 'No passkey yet.',
      /** When it was added, and last used. */
      added: (when: string) => `Added ${when}`,
      lastUsed: (when: string) => `last used ${when}`,
      /** A passkey a password manager syncs to the person's other devices (backed up). */
      synced: 'synced',
      unsupported: "This browser can't make passkeys: add one in another browser or on another device.",
      nameLabel: 'Name of the passkey',
      rename: 'Rename',
      renameNamed: (name: string) => `Rename ${name}`,
      save: 'Save',
      cancel: 'Cancel',
      remove: 'Remove',
      removeNamed: (name: string) => `Remove ${name}`,
      removeTitle: 'Remove this passkey?',
      removeText: (name: string) =>
        `You can no longer sign in with “${name}”. The passkey stays on your device or in your password manager until you delete it there.`,
      keep: 'Keep it',
      /** Not removable: the person's last way in. */
      last: 'Your last way to sign in: it stays until you have another (a password, another passkey or a linked login).',
      /** 403 reauth: signed in too long ago, and no password: sign in again (then adding works). */
      reauth: 'You signed in more than 15 minutes ago, or the app was switched to you since: sign in again first, then add it.',
      signInAgain: 'Sign in again with a passkey',
      signInAgainWith: (name: string) => `Sign in again with ${name}`,
    },
  },
  /** Asked when the server wants to be sure it is the person (accounts/proof.tsx): adding a way in, making a link. */
  proof: {
    password: 'Your password',
    passwordHint: 'You signed in more than 15 minutes ago, or the app was switched to you since: to be sure it is you.',
  },
  /** AUTH=header: a proxy in front signs people in. */
  header: {
    title: 'Not signed in',
    /** A 401: the proxy didn't name anyone (signed out there, or the app was opened past the proxy). */
    text: 'The proxy in front of this server signs people in, and it did not say who you are: you may have been signed out by your proxy. Open the app at the proxy’s address, or sign in there again.',
    /** More, instead of "Sign out". */
    signedIn: 'Signed in by your proxy: you sign out there.',
  },
  /** /setup/admin?token=…: the admin's setup link from the server's log. */
  setup: {
    title: 'Set up the admin',
    description: 'Choose the username and password of the admin of this server: you. The data already here becomes yours.',
    usernameHint: "Lower-case letters a–z, digits, '.', '_' and '-'.",
    displayName: 'Name to show',
    displayNameHint: 'How the app greets you, e.g. your first name.',
    submit: 'Set up and sign in',
    /** The link doesn't work (unknown, used, expired). */
    newLink: 'A restart of the server prints a new setup link in its log (as long as no admin has a password).',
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
    description: (name: string, username: string) => `For ${name} (${username}). Then you are signed in here, and signed out on every other device.`,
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
    text: 'Your data on this device is deleted from it; it stays on the server. You sign in again next time.',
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
      signedOut === 0 ? 'Password changed.' : `Password changed. Signed out on ${signedOut === 1 ? '1 other device' : `${signedOut} other devices`}.`,
    /** 403 reauth: a first password (none before) more than 15 minutes after signing in, or after a switch to them: sign in again first. */
    reauth: 'You signed in more than 15 minutes ago, or the app was switched to you since: sign in again first, then set it.',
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
  /** More → Account: the OIDC provider's logins linked (name: OIDC_NAME). */
  identities: {
    title: 'Linked sign-ins',
    description: (name: string) => `Sign in with your ${name} login, instead of or as well as a password.`,
    none: (name: string) => `No ${name} login is linked.`,
    link: (name: string) => `Link my ${name} login`,
    unlink: 'Unlink',
    unlinkNamed: (what: string) => `Unlink ${what}`,
    linked: (when: string) => `Linked ${when}`,
    /** The provider's login without an e-mail address. */
    login: (name: string) => `${name} login`,
    /** Not removable: the person's last way in. */
    last: 'Your last way to sign in: it stays until you have another (a password, a passkey or another login).',
  },
  /** The account switcher (accounts/Switcher.tsx): the people signed in on this device, switching, adding, locking. */
  switcher: {
    /** The header's button (the active person's initials). */
    open: (name: string) => `Who's using this? Now: ${name}`,
    title: "Who's using this?",
    description: 'The people signed in on this device. Tap a name to switch.',
    now: 'Using it now',
    hasPin: 'Has a PIN',
    waiting: (n: number) => (n === 1 ? '1 change waiting' : `${n} changes waiting`),
    switchTo: (name: string) => `Switch to ${name}`,
    pinFor: (name: string) => `${name}'s PIN`,
    pinSubmit: 'Switch',
    cancel: 'Cancel',
    add: 'Add person',
    lock: 'Lock',
    lockHint: 'Nobody uses the app until someone taps their name (and gives their PIN).',
    signOutActive: (name: string) => `Sign out ${name}`,
    signOut: 'Sign out',
    signOutNamed: (name: string) => `Sign out ${name}`,
    signOutTitle: (name: string) => `Sign out ${name} on this device?`,
    signOutText: (name: string) => `${name}'s data on this device is deleted from it; it stays on the server.`,
    signOutWaiting: (name: string, n: number) =>
      `${n === 1 ? '1 change' : `${n} changes`} of ${name}'s ${n === 1 ? 'was' : 'were'} not sent yet. Signing ${name} out now deletes ${n === 1 ? 'it' : 'them'} from this device: ${n === 1 ? 'it is' : 'they are'} lost.`,
    signOutConfirm: 'Sign out',
    keep: 'Keep signed in',
    offline: 'Switching needs a connection.',
    /** After the fifth wrong PIN, changes of theirs still waiting: kept until they sign in here again. */
    keptWaiting: (name: string) => `${name}'s waiting changes stay on this device: they are sent when ${name} signs in here again.`,
    /** The sign-in page while nobody is active (locked, or the active person signed out): pick a name. */
    someoneElse: 'Sign in someone else',
    /** The sign-in page in the switcher's "Add person". */
    adding: 'Add a person',
    addingNote: (name: string) => `${name} stays signed in on this device. Sign in the person to add.`,
    backTo: (name: string) => `Back to ${name}`,
  },
  /** More → Account: the PIN for switching to the person on a shared device. */
  pin: {
    title: 'PIN for switching',
    description:
      'With a PIN, someone else at this browser can’t switch to you, and so can’t see your data in the app or change it on the server through this device. Without one, anyone at the device can switch to you with one tap, admins included.',
    limits:
      'It doesn’t encrypt what this device keeps for you offline (someone with the browser’s developer tools can read it), and it is no way to sign in anywhere else. If you need more, use your own browser profile or device. Don’t reuse a PIN from elsewhere.',
    on: 'You have a PIN. Lock the app (the button at the top) when you leave the device.',
    pin: 'New PIN',
    again: 'New PIN again',
    hint: '4 to 6 digits.',
    differ: 'The two PINs are not the same.',
    format: 'A PIN is 4 to 6 digits.',
    set: 'Set PIN',
    change: 'Change PIN',
    remove: 'Remove PIN',
    saved: 'PIN saved.',
    removed: 'PIN removed.',
  },
  devices: {
    title: 'Signed-in devices',
    description: 'Where you are signed in. Signing out a device you no longer use (or have lost) ends its session.',
    /** "Firefox on Android"; one of them unknown: the other alone. */
    name: (browser: string | undefined, system: string | undefined) => (browser && system ? `${browser} on ${system}` : (browser ?? system ?? '')),
    unknown: 'Unknown device',
    thisDevice: 'This device',
    lastUsed: (when: string) => `Last used ${when}`,
    signedIn: (when: string) => `signed in ${when}`,
    signOut: 'Sign out',
    signOutNamed: (name: string) => `Sign out ${name}`,
  },
}
