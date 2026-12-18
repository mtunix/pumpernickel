// Vite plugin: writes dist/sw.js from client/sw.js with the build's version and file lists filled in.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

/** Cached on first use instead of on install: the barcode reader's chunk and wasm (~1 MB, often never needed), the licences. */
export const isLazy = (file: string) => file.endsWith('.wasm') || file.includes('zxing') || file.endsWith('third-party-licenses.txt')

function filesIn(dir: string, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesIn(path.join(dir, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
  )
}

/** The worker's source with the version (a hash of everything it caches, so any change is a new version) and lists. */
export function serviceWorkerSource(source: string, files: Map<string, string | Uint8Array>) {
  const urls = [...files.keys()]
    .filter((file) => !file.endsWith('.map'))
    .map((file) => `/${file}`)
    .sort()
  const hash = createHash('sha256').update(source)
  for (const url of urls) hash.update(url).update(files.get(url.slice(1))!)
  return source
    .replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
    .replace('__PRECACHE__', JSON.stringify(urls.filter((url) => !isLazy(url))))
    .replace('__LAZY__', JSON.stringify(urls.filter(isLazy)))
}

export function serviceWorker(options: { source: string; publicDir: string }): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post', // after Vite has added index.html to the bundle
    generateBundle(_output, bundle) {
      const files = new Map<string, string | Uint8Array>()
      for (const [name, item] of Object.entries(bundle)) files.set(name, item.type === 'chunk' ? item.code : item.source)
      for (const name of filesIn(options.publicDir)) files.set(name, readFileSync(path.join(options.publicDir, name)))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(readFileSync(options.source, 'utf8'), files) })
    },
  }
}
