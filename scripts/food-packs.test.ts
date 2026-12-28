// Building the food packs (food-packs.ts): files, manifest, and that a broken source never replaces good ones. What is
// in a pack is server/food-data/pack.test.ts's.
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { foodCountry } from '../server/food-data/countries.ts'
import type { FoodPacks } from '../server/food-data/pack.ts'
import { buildFoodPacks, copyFoodPacks, type PacksOptions } from './food-packs.ts'

const fixtures = path.join(import.meta.dirname, '../server/food-data/fixtures')

let dir: string
beforeEach(() => (dir = mkdtempSync(path.join(tmpdir(), 'packs-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const build = (options: Partial<PacksOptions> = {}) =>
  buildFoodPacks({
    out: path.join(dir, 'foods'),
    off: path.join(fixtures, 'off-sample.csv.gz'),
    bls: path.join(fixtures, 'bls-sample.zip'),
    usda: [path.join(fixtures, 'usda-sample.zip')],
    countries: [foodCountry('DE'), foodCountry('FR'), foodCountry('MT')],
    minRows: { bls: 1, usda: 1, off: 1 },
    log: () => {},
    ...options,
  })
const manifest = () => JSON.parse(readFileSync(path.join(dir, 'foods/foods.json'), 'utf8')) as FoodPacks

test('writes a pack per source and country, and a manifest that names each by its content', async () => {
  await build()
  const { format, packs } = manifest()
  expect(format).toBe(1)
  // (Malta has no product in the sample: below the floor of one, so it has no pack.)
  expect(packs.map(({ source, country, foods }) => [source, country, foods])).toEqual([
    ['bls', undefined, 11],
    ['usda', undefined, 27],
    ['off', 'DE', 10],
    ['off', 'FR', 2],
  ])
  for (const pack of packs) {
    const bytes = readFileSync(path.join(dir, 'foods', pack.file))
    expect(bytes.length).toBe(pack.bytes)
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(pack.sha256)
    expect(pack.file).toContain(pack.sha256.slice(0, 10))
    const lines = gunzipSync(bytes).toString().trimEnd().split('\n')
    expect(lines).toHaveLength(pack.foods + 2)
  }
  expect(readFileSync(path.join(dir, 'foods/README.txt'), 'utf8')).toContain('Open Database License')
  expect(readdirSync(dir)).toEqual(['foods']) // nothing left of the work
})

test('too few foods, or far fewer than last time, leave the packs there are', async () => {
  await build()
  const before = manifest()
  await expect(build({ minRows: { bls: 12, usda: 1, off: 1 } })).rejects.toThrow('Only 11 bls foods (expected at least 12)')
  const more = path.join(dir, 'last.json')
  writeFileSync(more, JSON.stringify({ ...before, packs: before.packs.map((pack) => (pack.country === 'FR' ? { ...pack, foods: 3 } : pack)) }))
  await expect(build({ previous: more })).rejects.toThrow('Only 2 foods for France, the last packs have 3 (--force to accept)')
  rmSync(more)
  expect(manifest()).toEqual(before)
  expect(readdirSync(dir)).toEqual(['foods'])
})

test('a country the last packs have never goes missing', async () => {
  await build()
  await expect(build({ countries: [foodCountry('DE')], previous: path.join(dir, 'foods/foods.json') })).rejects.toThrow('No pack for France any more')
})

test('the packs in use are copied as they are, or not at all', async () => {
  await build()
  const from = path.join(dir, 'foods/foods.json')
  const copy = () => copyFoodPacks({ from, out: path.join(dir, 'copy'), log: () => {} })
  await copy()
  const files = readdirSync(path.join(dir, 'foods'))
  expect(files).toHaveLength(6)
  expect(readdirSync(path.join(dir, 'copy'))).toEqual(files)
  for (const file of files) expect(readFileSync(path.join(dir, 'copy', file))).toEqual(readFileSync(path.join(dir, 'foods', file)))

  writeFileSync(path.join(dir, 'foods', manifest().packs[0].file), 'something else')
  await expect(copy()).rejects.toThrow('is not what the manifest says')
  expect(readdirSync(path.join(dir, 'copy'))).toEqual(files)
  expect(readdirSync(dir).sort()).toEqual(['copy', 'foods'])
})

test('more than the site may hold is refused', async () => {
  await expect(build({ maxBytes: 1000 })).rejects.toThrow('the site may hold 1000 bytes of them')
  expect(readdirSync(dir)).toEqual([])
})
