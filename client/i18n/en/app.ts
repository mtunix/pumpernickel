// The frame of the app: the bottom bar, the header and the More page (app/App.tsx, app/MorePage.tsx).

export const app = {
  tabs: { today: 'Today', training: 'Training', history: 'History', more: 'More' },
  mainNav: 'Main',
  back: 'Back',
  morePages: {
    plan: 'Plan',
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
  moreDescriptions: {
    plan: 'The weekly training plan',
    exercises: 'Exercises, muscle groups, activity per set',
    foods: 'Your foods, corrected products, recipes and combos',
    profile: 'Body, goal, macros, nutrient targets and meals',
    supplements: 'What you take, creatine and its water, past periods',
    data: 'Download your data, import from OpenNutriTracker, food database',
    settings: 'Language & format, units, theme, rest timer',
    about: 'Licence, source code and data sources',
    account: 'Name, password, signed-in devices, your data',
    users: 'Invite people, reset links, accounts',
  },
  /** With AUTH=header (the proxy in front signs people in): no password, devices, invites or reset links here. */
  moreByProxy: {
    account: 'Name, your data',
    users: 'Accounts: disable, delete, restore',
  },
}
