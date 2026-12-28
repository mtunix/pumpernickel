// The frame of the app: the bottom bar, the header and the More page (app/App.tsx, app/MorePage.tsx).

export const app = {
  tabs: { today: 'Today', training: 'Training', history: 'History', more: 'More' },
  mainNav: 'Main',
  back: 'Back',
  morePages: {
    plan: 'Plan',
    skills: 'Skills',
    exercises: 'Exercises',
    foods: 'Foods',
    profile: 'Profile & targets',
    supplements: 'Supplements',
    data: 'Data',
    settings: 'Settings',
    about: 'About',
    account: 'Account',
    users: 'Users',
  },
  /** The groups the pages are listed in. */
  moreGroups: { training: 'Training', body: 'Food & body', app: 'App' },
  moreDescriptions: {
    plan: 'The weekly training plan',
    skills: 'Front lever, handstand: step by step',
    exercises: 'With their muscle groups, bands and gyms',
    foods: 'Your foods, recipes and combos',
    profile: 'Body, goal, macros and nutrient limits',
    supplements: 'What you take and when, creatine',
    data: 'Download, import, food database',
    settings: 'Language, units, theme, reminders …',
    about: 'Licence, source code and data sources',
    account: 'Name, password, signed-in devices, your data',
    users: 'Invite people, reset links, accounts',
  },
  /** Without a server (standalone/): neither imports nor reminders. */
  moreOnDevice: {
    data: 'Where your data is, backup',
    settings: 'Language, units, theme, rest timer …',
  },
  /** With AUTH=header (the proxy in front signs people in): no password, devices, invites or reset links here. */
  moreByProxy: {
    account: 'Name, your data',
    users: 'Accounts: disable, delete, restore',
  },
}
