// The app without a server in a real browser (npm run e2e:standalone; docs/reference/standalone.md): the built files on
// a web server that has no API (e2e/serve.ts), once at the root of an address and once in a folder. For what no closer
// test sees: the worker, SQLite in the browser's files, the browser's locks between tabs, the built bundle.
//
// In Chromium; E2E_BROWSERS=firefox,webkit runs them in those as well (npx playwright install firefox webkit). WebKit
// needs system libraries: WEBKIT_PATH names another copy of it to run. firefox-android is the Firefox installed here, run
// by geckodriver with Android's settings (e2e/webdriver.ts).
import { defineConfig } from '@playwright/test'
import type { Engine } from './e2e/browsers.ts'

const port = Number(process.env.STANDALONE_E2E_PORT ?? 3931) // (another one when two checkouts run it at once)
const address = `http://localhost:${port}/`
const asked = (process.env.E2E_BROWSERS ?? '').split(',').filter(Boolean)
/** The Firefox that is installed, set as it is on Android (e2e/webdriver.ts): the one that stops tabs in the background. */
const firefoxOnAndroid = 'firefox-android'
const androidToo = asked.includes(firefoxOnAndroid)
const ofFirefox = '**/*.firefox.spec.ts'
const others = asked.filter((name) => name !== firefoxOnAndroid) as Engine[]

export default defineConfig<{ engine: Engine }>({
  testDir: 'e2e',
  outputDir: '../test-results/standalone',
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 240_000, // (the journey took 80 s in Firefox on a laptop busy with other test runs)
  expect: { timeout: 15_000 },
  reporter: 'list',
  projects: [
    { name: 'at the root', testIgnore: ofFirefox, use: { baseURL: address } },
    { name: 'in a folder', testIgnore: ofFirefox, use: { baseURL: `${address}pumpernickel/` } },
    ...(androidToo ? [{ name: firefoxOnAndroid, testMatch: ofFirefox, use: { baseURL: `${address}pumpernickel/` } }] : []),
    ...others.map((engine) => ({ name: engine, testIgnore: ofFirefox, use: { engine, baseURL: `${address}pumpernickel/` } })),
  ],
  webServer: {
    command: 'node e2e/serve.ts',
    url: address,
    env: { PORT: String(port) },
    timeout: 300_000,
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
})
