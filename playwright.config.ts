// The end-to-end happy paths (npm run e2e; docs/reference/develop.md, "Develop"): a phone-sized Chromium against the
// built app, served by server/main.ts as in production, on a fresh data folder each run. They check how the pieces join
// (the bundle and its lazy chunks, the service worker, IndexedDB, cookies and CSRF, the router), never a behaviour a
// closer test pins already (CLAUDE.md, "Tests: the closest, cheapest seam").
//
// E2E_BROWSER=firefox or webkit runs them in that one instead (npx playwright install firefox webkit): one a run, as the
// first journey claims the instance. WebKit needs system libraries.
import { defineConfig, devices } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The config is read again by every worker: the main process picks the folder, port and time zone once, and the
// workers inherit them through the environment.
process.env.E2E_DATA_DIR ??= mkdtempSync(join(tmpdir(), 'pumpernickel-e2e-'))
process.env.E2E_PORT ??= '3917' // not 3000 or 5173, where a development server may run
// The run's time zone, for the browser, the server and the tests' dates alike: one where it is about noon as the run
// starts (Etc/GMT-N is UTC+N, from 12:00 to 12:59 there), so "today" is one day for the whole run. A fixed zone made a
// run that crossed its midnight fail: the first run's weigh-in was on the day before by the time a journey came. E2E_TZ
// picks another.
const hour = new Date().getUTCHours()
process.env.E2E_TZ ??= hour === 12 ? 'Etc/GMT' : hour < 12 ? `Etc/GMT-${12 - hour}` : `Etc/GMT+${hour - 12}`
/** The browser, with a phone's window. (Playwright's Firefox has no phone mode: isMobile is refused there.) */
const browsers = {
  chromium: devices['Pixel 7'],
  firefox: { browserName: 'firefox', viewport: devices['Pixel 7'].viewport, hasTouch: true },
  webkit: devices['iPhone 15'],
} as const
const browser = (process.env.E2E_BROWSER || 'chromium') as keyof typeof browsers
if (!(browser in browsers)) throw new Error(`E2E_BROWSER is ${browser}; it can be ${Object.keys(browsers).join(', ')}.`)

const baseURL = `http://localhost:${process.env.E2E_PORT}`

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  // One instance, one person's data: the journeys run one after another (see the projects below).
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...browsers[browser], // a phone: the app is a PWA used on one
    baseURL,
    locale: 'en-GB',
    timezoneId: process.env.E2E_TZ, // the server's TZ below, so "today" is the same day for both
    trace: 'retain-on-failure',
  },
  projects: [
    // First: the fresh instance's admin claims it with the setup link and walks the setup. It saves their signed-in
    // browser (admin.json) for the journeys after it.
    { name: 'first run', testMatch: 'first-run.spec.ts' },
    {
      name: 'journeys',
      testIgnore: 'first-run.spec.ts',
      dependencies: ['first run'],
      use: { storageState: join(process.env.E2E_DATA_DIR, 'admin.json') },
    },
  ],
  webServer: {
    command: 'node e2e/server.ts',
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    // As docker stop: the server closes the database, then server.ts deletes the data folder.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    stdout: 'ignore', // in server.log in the data folder
    env: {
      PORT: process.env.E2E_PORT,
      TZ: process.env.E2E_TZ,
      // Passkeys work at http://localhost (docs/reference/accounts.md, "Passkeys"); the setup link names this address.
      PUBLIC_URL: baseURL,
      // No food import: it downloads about 1.5 GB. Own foods and quick add work without it.
      FOOD_IMPORT: 'off',
      // The limits stay on, 5 times as high: every journey is the admin's, so the suite is one person's busy hour in
      // a minute or two (about 400 requests a minute measured, the general limit is 1,000). The limits themselves are
      // pinned in server/platform/rate-limit.test.ts.
      RATE_LIMIT: '5',
      E2E_DATA_DIR: process.env.E2E_DATA_DIR,
    },
  },
})
