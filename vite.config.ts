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
  define: { __SOURCE_URL__: JSON.stringify(pkg.repository.url) },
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
    projects: [
      {
        extends: true,
        test: {
          name: 'server',
          include: ['server/**/*.test.ts', 'shared/**/*.test.ts', 'scripts/**/*.test.ts', 'mcp/**/*.test.ts', '*.test.ts'],
          environment: 'node',
          setupFiles: ['server/testing/test-setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'client',
          include: ['client/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['server/testing/test-setup.ts', 'client/testing/test-setup.ts'],
          // Page tests walk whole flows (a recipe takes ~3 s on a laptop); the image's test stage may run them on a Raspberry Pi.
          testTimeout: 20_000,
        },
      },
    ],
  },
})
