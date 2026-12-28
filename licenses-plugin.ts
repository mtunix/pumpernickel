// Vite plugin: writes dist/third-party-licenses.txt with the licence of every npm package bundled into the app.
// MIT, ISC, BSD, Apache-2.0 and the font's OFL ask that their notice goes along with each copy, and every browser
// that opens the app gets a copy. The server's packages keep their own licence files in node_modules.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin, Rollup } from 'vite'

export const licensesFile = 'third-party-licenses.txt'

export type BundledPackage = { name: string; version: string; license: string; text: string }

/** The directory of the package a module belongs to (scoped names too), or none for the app's own files. */
export function packageDir(id: string) {
  const file = id
    .replace(/^\0/, '')
    .replace(/[?#].*$/, '')
    .replaceAll('\\', '/')
  const marker = '/node_modules/'
  const at = file.lastIndexOf(marker)
  if (at < 0) return undefined
  const parts = file.slice(at + marker.length).split('/')
  const name = parts[0].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
  return file.slice(0, at + marker.length) + name
}

/** A package's name, version, licence and the text of its licence file. */
export function readPackage(dir: string): BundledPackage {
  const json = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
  const license = typeof json.license === 'string' ? json.license : (json.license?.type ?? 'see package')
  const file = readdirSync(dir).find((name) => /^(licen[cs]e|copying)(\.|-|$)/i.test(name))
  const text = file ? readFileSync(path.join(dir, file), 'utf8').trim() : `(The package has no licence file; its package.json says ${license}.)`
  return { name: json.name, version: json.version, license, text }
}

export function licensesText(packages: BundledPackage[]) {
  const unique = new Map(packages.map((p) => [`${p.name}@${p.version}`, p]))
  const sorted = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name))
  const header = [
    'Pumpernickel is free software under the GNU Affero General Public License v3.0 or later (LICENSE in its source).',
    'The app in your browser includes the following open-source software. Their licences follow, unchanged.',
    '',
    ...sorted.map((p) => `  ${p.name} ${p.version} (${p.license})`),
  ]
  const sections = sorted.map((p) => [`${'='.repeat(78)}`, `${p.name} ${p.version} (${p.license})`, '='.repeat(78), '', p.text].join('\n'))
  return `${[header.join('\n'), ...sections].join('\n\n')}\n`
}

/** Adds the packages of a bundle to dirs. Only modules with code in the output: radix-ui imports every component, most are tree-shaken away. */
function addBundled(dirs: Set<string>, bundle: Rollup.OutputBundle) {
  for (const item of Object.values(bundle)) {
    if (item.type !== 'chunk') continue
    for (const [id, module] of Object.entries(item.modules)) {
      const dir = module.renderedLength > 0 ? packageDir(id) : undefined
      if (dir) dirs.add(dir)
    }
  }
}

/** For a worker's bundle (Vite's worker.plugins): the packages it has go into dirs, for thirdPartyLicenses to list. */
export const bundledPackages = (dirs: Set<string>): Plugin => ({
  name: 'bundled-packages',
  apply: 'build',
  generateBundle: (_output, bundle) => addBundled(dirs, bundle),
})

/**
 * `packages`: also listed when the module graph doesn't show them (the font, imported by CSS).
 * `inWorkers`: the packages a worker's bundle has (bundledPackages, which Vite makes on its own, before the page's).
 * `extra`: software inside a package under its own licence (zxing-cpp, compiled into zxing-wasm's reader).
 */
export function thirdPartyLicenses(options: {
  root: string
  packages: string[]
  extra: (Omit<BundledPackage, 'text'> & { file: string })[]
  inWorkers?: Set<string>
}): Plugin {
  return {
    name: 'third-party-licenses',
    apply: 'build',
    generateBundle(_output, bundle) {
      const dirs = new Set(options.packages.map((name) => path.join(options.root, 'node_modules', name)))
      for (const dir of options.inWorkers ?? []) dirs.add(dir)
      addBundled(dirs, bundle)
      const packages = [...dirs].map(readPackage)
      for (const { file, ...extra } of options.extra) packages.push({ ...extra, text: readFileSync(path.join(options.root, file), 'utf8').trim() })
      this.emitFile({ type: 'asset', fileName: licensesFile, source: licensesText(packages) })
    },
  }
}
