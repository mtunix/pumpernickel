import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { serviceWorker } from './sw-plugin.ts'

export default defineConfig({
  root: 'client',
  plugins: [
    react(),
    tailwindcss(),
    serviceWorker({ source: path.resolve(import.meta.dirname, 'client/sw.js'), publicDir: path.resolve(import.meta.dirname, 'client/public') }),
  ],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'client') } },
  build: { outDir: '../dist', emptyOutDir: true },
  // In development the API runs separately (npm run dev:server).
  server: { proxy: { '/api': 'http://localhost:3000' } },
  test: {
    root: '.',
    globals: true,
    unstubGlobals: true,
    env: { TZ: 'Europe/Berlin' }, // the household's time zone, so date tests mean the same everywhere
    projects: [
      { extends: true, test: { name: 'server', include: ['server/**/*.test.ts'], environment: 'node' } },
      {
        extends: true,
        test: {
          name: 'client',
          include: ['client/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['client/test-setup.ts'],
          // Page tests walk whole flows (a recipe takes ~3 s on a laptop); the Docker build runs them on the Pi.
          testTimeout: 20_000,
        },
      },
    ],
  },
})
