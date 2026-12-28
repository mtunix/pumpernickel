import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { thirdPartyLicenses } from './licenses-plugin.ts'
import { serviceWorker } from './sw-plugin.ts'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  root: 'client',
  plugins: [
    react(),
    tailwindcss(),
    thirdPartyLicenses({
      root: import.meta.dirname,
      packages: ['@fontsource-variable/geist'], // imported by styles.css, not seen as a module
      extra: [{ name: 'zxing-cpp', version: '(compiled into zxing-wasm)', license: 'Apache-2.0', file: 'licenses/zxing-cpp.txt' }],
    }),
    serviceWorker({ source: path.resolve(import.meta.dirname, 'client/sw.js'), publicDir: path.resolve(import.meta.dirname, 'client/public') }),
  ],
  // The source code link of More → About (the AGPL asks a server to offer its users the source).
  define: { __SOURCE_URL__: JSON.stringify(pkg.repository.url), __STANDALONE__: 'false', __OWN_NAMES__: "''" },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'client') } },
  build: { outDir: '../dist', emptyOutDir: true },
  // In development the API runs separately (npm run dev:server).
  server: { proxy: { '/api': 'http://localhost:3000' } },
  test: {
    root: '.',
    globals: true,
    unstubGlobals: true,
    env: { TZ: 'Europe/Berlin' }, // the household's time zone, so date tests mean the same everywhere
    // Test runs on this machine take turns, from any checkout or worktree (TEST_LOCK=off runs at once).
    globalSetup: ['scripts/test-lock.ts'],
    // A change to one runs every test (vitest related, npm run test:related): vitest's own (package.json, this file),
    // and the migrations, which the ORM loads by their path, past what imports what (server/platform/orm.ts).
    forceRerunTriggers: ['**/package.json', '**/{vitest,vite}.config.*', '**/server/migrations/**'],
    projects: [
      {
        extends: true,
        test: {
          name: 'server',
          include: ['server/**/*.test.ts', 'shared/**/*.test.ts', 'scripts/**/*.test.ts', 'mcp/**/*.test.ts', 'standalone/**/*.test.ts', '*.test.ts'],
          environment: 'node',
          setupFiles: ['server/testing/test-setup.ts'],
          // Room for a machine busy with other runs: at a load of 30 to 42 on 8 cores the slowest ran out of 5 s
          // (5.0 to 5.2 s, 2026-12-23); at 60 they would take about 8. On PGlite 4 times this
          // (server/testing/test-databases.ts).
          testTimeout: 15_000,
          // A file's beforeAll may build a foods database (importFoods: diary, recipes, foods, country, usda, the
          // import runner), the work the import child does, which took up to 34.5 s beside five busy loops (at nice
          // 10); in-process at normal priority it needs less, but more than vitest's 10 s may be needed at that load.
          hookTimeout: 30_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'client',
          include: ['client/**/*.test.{ts,tsx}', 'standalone/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['server/testing/test-setup.ts', 'client/testing/test-setup.ts'],
          // Page tests walk whole flows (a recipe takes ~3 s on a laptop); the image's test stage may run them on a Raspberry Pi.
          testTimeout: 20_000,
        },
      },
    ],
  },
})
