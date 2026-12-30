// Builds the app without a server (npm run build:standalone): files alone, for any web server. SITE_URL says where they
// will be, by default at the root of an address; a folder alone goes with --base (npm run build:standalone -- --base
// /pumpernickel/). The app with a server is built by ../vite.config.ts.
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { defineConfig } from 'vite'
import { bundledPackages, thirdPartyLicenses } from '../licenses-plugin.ts'
import pkg from '../package.json' with { type: 'json' }
import { appVersion } from '../server/platform/version.ts'
import { serviceWorker } from '../sw-plugin.ts'
import { staticHost } from './static-host.ts'
import { foodPacksBeside } from './foods/vite-plugin.ts'
import { names } from './names.ts'
import { siteFolder } from './site-address.ts'
import { withoutFiles } from './without-files.ts'

const root = path.resolve(import.meta.dirname, '..')
const publicDir = path.join(root, 'client/public')
const inWorkers = new Set<string>()

/**
 * When what is built was made, in seconds: the commit's time (SOURCE_DATE_EPOCH, the usual variable for it, goes first),
 * else now. The same commit so builds the same files, and a later one has a higher number (tabs.ts).
 */
function buildNumber() {
  try {
    return Number(process.env.SOURCE_DATE_EPOCH || execFileSync('git', ['log', '-1', '--format=%ct'], { cwd: root, encoding: 'utf8', stdio: 'pipe' }))
  } catch {
    return Math.floor(Date.now() / 1000) // (not a git checkout)
  }
}

export default defineConfig({
  base: siteFolder(process.env.SITE_URL),
  root: import.meta.dirname,
  publicDir,
  plugins: [
    react(),
    tailwindcss(),
    foodPacksBeside(process.env.FOOD_PACKS ?? path.join(root, 'food-packs')),
    thirdPartyLicenses({
      root,
      packages: ['@fontsource-variable/geist'],
      extra: [{ name: 'zxing-cpp', version: '(compiled into zxing-wasm)', license: 'Apache-2.0', file: 'licenses/zxing-cpp.txt' }],
      inWorkers,
    }),
    // (SQLite's wasm is needed at every start, so only the barcode reader waits for its first use.)
    serviceWorker({ source: path.join(root, 'client/sw.js'), publicDir, names, isLazy: (file) => file.includes('zxing') }),
    staticHost(),
  ],
  worker: {
    format: 'es',
    plugins: () => [withoutFiles(), bundledPackages(inWorkers)],
    // What a worker loads with its first file is in a file of its own, so that nothing imports the first one: Safari on
    // an iPhone runs it a second time then (docs/reference/standalone.md).
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'worker-parts', tags: ['$initial'], test: (id) => !id.endsWith('worker.ts') }] } } },
  },
  define: {
    __SOURCE_URL__: JSON.stringify(pkg.repository.url),
    __STANDALONE__: 'true',
    __OWN_NAMES__: JSON.stringify(names),
    __APP_VERSION__: JSON.stringify(appVersion()),
    __BUILD__: String(buildNumber()),
  },
  resolve: { alias: { '@': path.join(root, 'client') } },
  // (Its wasm is found beside its code, which a pre-bundled copy would not have.)
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'], rolldownOptions: { plugins: [withoutFiles()] } },
  build: { outDir: path.join(root, 'dist-standalone'), emptyOutDir: true },
  server: { port: 5174 },
})
