// The app without a server in a real browser (npm run e2e:standalone; docs/reference/standalone.md): the built files on
// a web server that has no API (e2e/serve.ts), once at the root of an address and once in a folder. For what no closer
// test sees: the worker, SQLite in the browser's files, the browser's locks between tabs, the built bundle.
//
// In Chromium; E2E_BROWSERS=firefox,webkit runs them in those as well (npx playwright install firefox webkit). WebKit
// needs system libraries: WEBKIT_PATH names another copy of it to run. Also there, by name: firefox-background, the Firefox
// installed here, set to treat a tab in the background as on Android; android, Firefox and Chrome on the device adb knows;
// iphone, Safari in Xcode's simulator (macOS).
import { defineConfig } from '@playwright/test'
import type { Engine } from './e2e/browsers.ts'

const port = Number(process.env.STANDALONE_E2E_PORT ?? 3931) // (another one when two checkouts run it at once)
const address = `http://localhost:${port}/`
const asked = (process.env.E2E_BROWSERS ?? '').split(',').filter(Boolean)
/** Browsers as people have them, each with journeys of its own (e2e/webdriver.ts). */
const driven: Record<string, string> = {
  'firefox-background': '**/*.firefox.spec.ts',
  android: '**/*.android.spec.ts',
  iphone: '**/*.iphone.spec.ts',
}
const testIgnore = Object.values(driven)
const others = asked.filter((name) => !(name in driven)) as Engine[]

export default defineConfig<{ engine: Engine }>({
  testDir: 'e2e',
  outputDir: '../test-results/standalone',
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 240_000, // (the journey took 80 s in Firefox on a laptop busy with other test runs)
  expect: { timeout: 15_000 },
  reporter: 'list',
  projects: [
    { name: 'at the root', testIgnore, use: { baseURL: address } },
    { name: 'in a folder', testIgnore, use: { baseURL: `${address}pumpernickel/` } },
    ...asked.filter((name) => name in driven).map((name) => ({ name, testMatch: driven[name], use: { baseURL: `${address}pumpernickel/` } })),
    ...others.map((engine) => ({ name: engine, testIgnore, use: { engine, baseURL: `${address}pumpernickel/` } })),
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
