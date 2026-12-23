// The phone the scripts look at the app on: a Chromium the size of a Pixel 7, twice the pixels, in English (UK) and
// the demo's time zone (screenshots.ts, shot.ts, dev-instance.ts --seed).
import { devices } from '@playwright/test'
import { demoTimezone } from './demo-data.ts'

export const phone = {
  ...devices['Pixel 7'],
  deviceScaleFactor: 2,
  locale: 'en-GB',
  timezoneId: demoTimezone,
  colorScheme: 'light',
  serviceWorkers: 'block', // what the server serves now, not a copy the worker kept
} as const
