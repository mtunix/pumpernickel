// More → Settings (settings/SettingsPage.tsx) with the meal names (diary/MealNamesCard.tsx) and the reminders
// (reminders/RemindersCard.tsx); the language and units choices are also in the setup. Theme names are not translated
// (client/themes/).

export const settings = {
  language: {
    title: 'Language & format',
    description: 'Also how numbers, dates and times are written. What you typed and food names stay as they are.',
    auto: 'Automatic (browser)',
  },
  units: {
    title: 'Units',
    description: 'How weights, heights and amounts are shown and entered. You can switch any time: what is stored stays the same.',
    metric: 'Metric',
    imperial: 'Imperial',
    imperialNote:
      'Body weight and lifted weights in lb, height in feet and inches, waist and neck in inches, macros in g per lb, and food amounts in oz (fl oz for drinks; g and ml can still be typed). Nutrients stay per 100 g.',
  },
  theme: {
    title: 'Theme',
    description: 'The colours of the app. Light or dark follows your phone.',
  },
  restTimer: {
    title: 'Rest timer',
    description: 'Counts down your rest after each set you log on Training.',
    off: { label: 'Off' },
    silent: { label: 'Silent', hint: 'Vibrates at the end, where the phone can' },
    sound: { label: 'With sound', hint: 'Beeps for the last 3 seconds and at the end, and vibrates' },
    note: 'It runs as long as the exercise says (More → Exercises), else the plan (“3 min rest”), else 2:00. With the screen off or another app in front, the phone may delay the signal or leave it out. The time left stays right.',
  },

  waist: {
    title: 'Waist',
    description: 'How often Today asks for your waist. Its field then shows below your weight until you measure.',
    everyWeeks: (weeks: number) => (weeks === 1 ? 'Every week' : `Every ${weeks} weeks`),
    off: { label: 'Off', hint: 'Only your weight is asked; what you measured stays in History' },
  },

  /** The names of the four meals (diary/MealNamesCard.tsx); the names themselves come from the server. */
  meals: {
    title: 'Meal names',
    description: 'What the four meals of a day are called. An empty name goes back to the default.',
    form: 'Meal names',
    name: (n: number) => `Name of meal ${n}`,
    save: 'Save meal names',
  },

  /** Push reminders via ntfy (reminders/RemindersCard.tsx). */
  reminders: {
    title: 'Reminders',
    description: 'Push messages when you haven’t weighed in, logged food or taken your supplements by a time.',
    /** While they are on, under the switch. */
    how: 'They come through ntfy: subscribe to the topic below in the ntfy app. At most one of each a day; the times for supplements are under More → Supplements.',
    on: 'Reminders on',
    server: 'ntfy server',
    serverDefault: (url: string) => `Empty: ${url} (set on the server).`,
    topic: 'Topic',
    weighInBy: 'No weigh-in by',
    loggedBy: 'Nothing logged by',
    emptyTime: 'An empty time switches that reminder off. A day marked complete counts as logged.',
    save: 'Save reminders',
    test: 'Send test message',
    testSent: 'Test message sent. It should be on the phone now.',
  },
}
