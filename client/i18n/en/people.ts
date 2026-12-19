// More → Users (accounts/UsersPage.tsx), an admin's: the people of this server, invites and reset links. An admin
// manages the accounts, never anyone's data.

export const people = {
  invite: {
    title: 'Invite someone',
    description: 'A link with which one new person makes their own account. It works once, for 7 days.',
    role: 'They join as',
    member: 'Member',
    memberHint: 'Uses the app with their own data.',
    admin: 'Admin',
    adminHint: 'Also manages the people here (never their data) and the food data.',
    note: 'For whom (optional)',
    noteHint: 'Only admins see it, in the list of open invites.',
    submit: 'Make an invite link',
  },
  /** A link just made (an invite or a reset link): shown here once. */
  link: {
    label: 'The link',
    copy: 'Copy',
    copied: 'Copied.',
    inviteOnce: 'Shown only now: copy it and send it to them, e.g. in a chat. It works once, for 7 days.',
    resetOnce: (name: string) =>
      `Shown only now: copy it and send it to ${name}. With it they set a new password, once, within 24 hours; they are then signed out everywhere else.`,
    done: 'Done',
  },
  invites: {
    title: 'Open invites',
    none: 'No open invites.',
    /** "Member · for Bea · until 24 Dec 2026 · by ann" */
    /** role: null when it is the line's title already (an invite without a note). */
    line: (role: string | null, until: string, by: string | null) => `${role ? `${role} · ` : ''}until ${until}${by ? ` · by ${by}` : ''}`,
    withdraw: 'Withdraw',
    withdrawNamed: (what: string) => `Withdraw the invite ${what}`,
  },
  list: {
    title: 'People',
    description: 'The accounts on this server. You see their names and when they last signed in, never their data.',
    you: 'You',
    admin: 'Admin',
    disabled: 'Disabled',
    deleted: 'Deleted',
    /** "Joined 1 Dec 2026 · last signed in 16 Dec 2026" */
    since: (joined: string, lastSignIn: string | null) => `Joined ${joined} · ${lastSignIn ? `last signed in ${lastSignIn}` : 'never signed in'}`,
    removedOn: (date: string) => `Its data is removed on ${date}, unless you undo the delete before.`,
    actionsOf: (name: string) => `Actions for ${name}`,
  },
  actions: {
    makeAdmin: 'Make admin',
    makeMember: 'Make member',
    resetLink: 'Reset link',
    disable: 'Disable',
    enable: 'Enable',
    delete: 'Delete',
    restore: 'Undo delete',
  },
  /** The question before a change; name: the person's display name. */
  confirm: {
    makeAdmin: (name: string) => `Make ${name} an admin?`,
    makeAdminText: 'Admins manage the people here and the food data. They never see anyone’s data.',
    makeMember: (name: string) => `Make ${name} a member?`,
    makeMemberSelf: 'Make yourself a member?',
    makeMemberText: 'They no longer manage the people here or the food data.',
    makeMemberSelfText: 'You no longer manage the people here or the food data. Another admin can make you an admin again.',
    disable: (name: string) => `Disable ${name}?`,
    disableText: 'They are signed out on every device at once and can’t sign in until you enable them again. Their data stays as it is.',
    delete: (name: string) => `Delete ${name}?`,
    deleteText:
      'They are signed out on every device at once and can’t sign in. After 30 days the account and all its data are removed for good; until then you can undo it.',
    cancel: 'Cancel',
  },
  /** A link lets someone in: more than 15 minutes after signing in (or after a switch to them), the admin's password or a sign-in again first. */
  proof: {
    password: 'Your password',
    passwordHint: 'You signed in more than 15 minutes ago, or the app was switched to you since: to be sure it is you.',
    signInAgain: 'You signed in more than 15 minutes ago, or the app was switched to you since: sign in again first, then make the link.',
    submit: 'Make the link',
  },
}
