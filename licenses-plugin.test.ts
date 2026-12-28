import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { bundledPackages, licensesText, packageDir, readPackage } from './licenses-plugin.ts'

test('a module belongs to the package directory it sits in, scoped names too', () => {
  expect(packageDir('/app/node_modules/react/cjs/react.production.js')).toBe('/app/node_modules/react')
  expect(packageDir('/app/node_modules/@radix-ui/react-dialog/dist/index.mjs')).toBe('/app/node_modules/@radix-ui/react-dialog')
  expect(packageDir('/app/node_modules/zxing-wasm/node_modules/type-fest/index.js?v=1')).toBe('/app/node_modules/zxing-wasm/node_modules/type-fest')
  expect(packageDir('\0/app/node_modules/react/index.js?commonjs-proxy')).toBe('/app/node_modules/react')
  expect(packageDir('/app/client/App.tsx')).toBeUndefined()
  expect(packageDir('\0vite/preload-helper.js')).toBeUndefined()
})

test('reads name, version, licence and the licence file; says so when a package has none', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'licenses-'))
  const withFile = path.join(dir, 'a')
  const without = path.join(dir, 'b')
  mkdirSync(withFile)
  mkdirSync(without)
  writeFileSync(path.join(withFile, 'package.json'), JSON.stringify({ name: 'a', version: '1.0.0', license: 'MIT' }))
  writeFileSync(path.join(withFile, 'LICENSE.md'), 'MIT License\n\nCopyright (c) A\n')
  writeFileSync(path.join(without, 'package.json'), JSON.stringify({ name: 'b', version: '2.0.0', license: { type: 'ISC' } }))

  expect(readPackage(withFile)).toEqual({ name: 'a', version: '1.0.0', license: 'MIT', text: 'MIT License\n\nCopyright (c) A' })
  expect(readPackage(without)).toEqual({ name: 'b', version: '2.0.0', license: 'ISC', text: '(The package has no licence file; its package.json says ISC.)' })
})

test('the file lists each package once, sorted, then every licence text', () => {
  const text = licensesText([
    { name: 'react', version: '19.0.0', license: 'MIT', text: 'React licence' },
    { name: 'clsx', version: '2.1.1', license: 'MIT', text: 'clsx licence' },
    { name: 'react', version: '19.0.0', license: 'MIT', text: 'React licence' },
  ])
  expect(text).toMatch(/^Pumpernickel is free software under the GNU Affero General Public License/)
  expect(text).toContain('  clsx 2.1.1 (MIT)\n  react 19.0.0 (MIT)')
  expect(text.match(/React licence/g)).toHaveLength(1)
  expect(text.indexOf('clsx licence')).toBeLessThan(text.indexOf('React licence'))
})

test("a worker's bundle names its packages, those with code in it", () => {
  const dirs = new Set<string>()
  const modules = {
    '/app/node_modules/kysely/a.js': { renderedLength: 9 },
    '/app/node_modules/dayjs/b.js': { renderedLength: 0 },
    '/app/server/app.ts': { renderedLength: 9 },
  }
  const { generateBundle } = bundledPackages(dirs)
  ;(generateBundle as unknown as (options: object, bundle: object) => void)({}, { 'worker.js': { type: 'chunk', modules }, 'sqlite3.wasm': { type: 'asset' } })
  expect([...dirs]).toEqual(['/app/node_modules/kysely'])
})
