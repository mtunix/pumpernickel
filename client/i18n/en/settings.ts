// More → Settings (settings/SettingsPage.tsx); the language and units choices are also in the setup. Theme names are
// not translated (client/themes/).

export const settings = {
  language: {
    title: 'Language & format',
    description:
      'The language of the app and how numbers, dates and times are written. Automatic follows the browser. Your own entries, food names and activity descriptions stay as they are.',
    auto: 'Automatic (browser)',
  },
  units: {
    title: 'Units',
    description: 'How weights, heights and amounts are shown and entered. What is stored stays the same, so you can switch any time; kcal stay kcal.',
    metric: 'Metric',
    imperial: 'Imperial',
    imperialNote:
      'Imperial: body weight and lifted weights in lb, height in feet and inches, waist and neck in inches, macros in g per lb, and food amounts in oz (fl oz for drinks; g and ml can still be typed). Nutrients stay per 100 g.',
  },
  theme: {
    title: 'Theme',
    description: 'The colours of the app. Light or dark follows your phone.',
  },
  restTimer: {
    title: 'Rest timer',
    description:
      'Counts down your rest after each set you log on Training. Its length is the exercise’s own (More → Exercises), else what the plan says (“3 min rest”), else 2:00.',
    off: { label: 'Off' },
    silent: { label: 'Silent', hint: 'Vibrates at the end, where the phone can' },
    sound: { label: 'With sound', hint: 'Beeps for the last 3 seconds and at the end, and vibrates' },
    note: 'With the screen off or another app in front, the phone may delay the signal or leave it out. The time left stays right.',
  },
}
