// Builds the app without a server (npm run build:standalone): files alone, for any web server. --base says where they
// will be: / (the default) or a folder, as /pumpernickel/ of a GitHub Pages project (npm run build:standalone -- --base
// /pumpernickel/). The app with a server is built by ../vite.config.ts.
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { defineConfig } from 'vite'
import { bundledPackages, thirdPartyLicenses } from '../licenses-plugin.ts'
import pkg from '../package.json' with { type: 'json' }
import { appVersion } from '../server/platform/version.ts'
import { serviceWorker } from '../sw-plugin.ts'
import { withoutFiles } from './without-files.ts'

const root = path.resolve(import.meta.dirname, '..')
const publicDir = path.join(root, 'client/public')
const inWorkers = new Set<string>()

export default defineConfig({
  root: import.meta.dirname,
  publicDir,
  plugins: [
    react(),
    tailwindcss(),
    thirdPartyLicenses({
      root,
      packages: ['@fontsource-variable/geist'],
      extra: [{ name: 'zxing-cpp', version: '(compiled into zxing-wasm)', license: 'Apache-2.0', file: 'licenses/zxing-cpp.txt' }],
      inWorkers,
    }),
    // (SQLite's wasm is needed at every start, so only the barcode reader waits for its first use.)
    serviceWorker({ source: path.join(root, 'client/sw.js'), publicDir, isLazy: (file) => file.includes('zxing') }),
  ],
  worker: { format: 'es', plugins: () => [withoutFiles(), bundledPackages(inWorkers)] },
  define: {
    __SOURCE_URL__: JSON.stringify(pkg.repository.url),
    __STANDALONE__: 'true',
    __APP_VERSION__: JSON.stringify(appVersion()),
  },
  resolve: { alias: { '@': path.join(root, 'client') } },
  // (Its wasm is found beside its code, which a pre-bundled copy would not have.)
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'], rolldownOptions: { plugins: [withoutFiles()] } },
  build: { outDir: path.join(root, 'dist-standalone'), emptyOutDir: true },
  server: { port: 5174 },
})
