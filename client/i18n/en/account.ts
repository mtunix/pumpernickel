// Signing in and the account (signin/, account.ts): the sign-in page outside the app.

export const account = {
  /** No connection while signing in (or loading what the sign-in page offers). */
  offline: 'No connection to the server. Signing in needs one.',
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
}
