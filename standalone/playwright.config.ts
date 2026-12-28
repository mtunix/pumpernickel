// The app without a server in a real browser (npm run e2e:standalone; docs/reference/standalone.md): the built files on
// a web server that has no API (e2e/serve.ts), once at the root of an address and once in a folder. One journey, for
// what no closer test sees: the worker, SQLite in the browser's files, the built bundle.
import { defineConfig, devices } from '@playwright/test'

const port = 3931
const address = `http://localhost:${port}/`

export default defineConfig({
  testDir: 'e2e',
  outputDir: '../test-results/standalone',
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: { ...devices['Pixel 7'], locale: 'en-GB', trace: 'retain-on-failure' },
  projects: [
    { name: 'at the root', use: { baseURL: address } },
    { name: 'in a folder', use: { baseURL: `${address}pumpernickel/` } },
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
