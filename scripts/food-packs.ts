// Builds the food packs an app without a server downloads (server/food-data/pack.ts says what one is): the BLS, the
// USDA's foods, and the Open Food Facts products of every food country, read from the export in one pass.
//   node scripts/food-packs.ts --out dir [--previous foods.json|url] [--off path|url] [--bls path|url]
//                              [--usda path|url …] [--country XX …] [--max-mb 900] [--force]
//   node scripts/food-packs.ts --out dir --copy foods.json|url
// Without --off/--bls/--usda the official downloads are used. Writes dir: the packs, foods.json (the manifest:
// FoodPacks) and README.txt (whose data it is). A pack's name has its content's hash, so a manifest never names a file
// of another build. dir is replaced only when everything worked; and with --previous (the manifest in use, e.g. the
// published one) not when a country lost more than a fifth of its foods or its pack: more likely a broken export.
// --copy takes the packs beside that manifest as they are, checked: for a new version of the app between two builds of
// them. Nothing is uploaded.
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { createGzip } from 'node:zlib'
import { blsDownloadUrl, readBls } from '../server/food-data/bls.ts'
import { foodCountries, foodCountry, type FoodCountry } from '../server/food-data/countries.ts'
import { downloadTo, fileVersion, isUrl, openSource } from '../server/food-data/download.ts'
import { emptyOffStats, offDownloadUrl, readOffProducts } from '../server/food-data/off-export.ts'
import { packCredits, packEnd, packFood, packFormat, packStart, type FoodPack, type FoodPacks, type PackAbout } from '../server/food-data/pack.ts'
import { downloadUsda, emptyUsdaStats, readUsda, usdaDownloadUrls } from '../server/food-data/usda.ts'
import type { RefFood, RefSource } from '../shared/food-data/item.ts'

export type PacksOptions = {
  out: string
  off?: string // a path or URL, as the two below; default the downloads
  bls?: string
  usda?: string[]
  countries?: readonly FoodCountry[] // default all food countries
  previous?: string // the manifest in use, a path or URL
  force?: boolean // also when far fewer foods than in the previous packs
  minRows?: Record<RefSource, number>
  maxBytes?: number
  log?: (message: string) => void
}

/** As the import's (server/food-data/import.ts): fewer means a broken download or a changed format. */
const defaultMinRows: Record<RefSource, number> = { bls: 5000, usda: 5000, off: 100 }
/** A GitHub Pages site may have 1 GB; the app itself needs a few MB of it. */
const defaultMaxBytes = 900_000_000

/** A pack being written to a file in dir; end names it by its content. */
function startPack(dir: string, about: PackAbout) {
  const name = [about.source, about.country?.toLowerCase()].filter(Boolean).join('-')
  const temporary = path.join(dir, `${name}.part`)
  const gzip = createGzip({ level: 9 })
  const hash = createHash('sha256')
  let bytes = 0
  gzip.on('data', (chunk: Buffer) => {
    hash.update(chunk)
    bytes += chunk.length
  })
  const written = once(gzip.pipe(createWriteStream(temporary)), 'finish')
  let foods = 0
  let lines = packStart(about)

  async function write() {
    const text = lines
    lines = ''
    if (!gzip.write(text)) await once(gzip, 'drain')
  }

  return {
    async add(food: RefFood) {
      lines += packFood(food)
      foods++
      if (lines.length > 100_000) await write()
    },
    async end(): Promise<FoodPack> {
      gzip.end(lines + packEnd(foods))
      await written
      const sha256 = hash.digest('hex')
      const file = `${name}-${sha256.slice(0, 10)}.jsonl.gz`
      renameSync(temporary, path.join(dir, file))
      return { ...about, file, bytes, foods, sha256 }
    },
  }
}

async function manifestAt(source: string): Promise<FoodPacks> {
  if (!isUrl(source)) return JSON.parse(readFileSync(source, 'utf8'))
  const response = await fetch(source)
  if (!response.ok) throw new Error(`The previous manifest ${source} can't be read: HTTP ${response.status}`)
  return response.json()
}

/** A pack whole (35 MB at most): Node's fetch can fail on a stream written slower than its server closes. */
async function bytesAt(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} can't be read: HTTP ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

/** Puts work's packs in out's place. (out is this script's own from an earlier run, or not there: another folder is never replaced.) */
function replace(out: string, work: string) {
  if (existsSync(out) && !existsSync(path.join(out, 'foods.json'))) throw new Error(`${out} is there and has no food packs: not replaced`)
  rmSync(out, { recursive: true, force: true })
  renameSync(work, out)
}

/** Copies the packs from names (a manifest's path or URL) to out, none of them changed on the way. */
export async function copyFoodPacks({ from, out: folder, log = console.log }: { from: string; out: string; log?: (message: string) => void }) {
  const manifest = await manifestAt(from)
  if (manifest.format !== packFormat) throw new Error(`${from} has packs of format ${manifest.format}, this version reads ${packFormat}: build them anew`)
  const out = path.resolve(folder)
  const work = `${out}.new`
  rmSync(work, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
  try {
    for (const { file, sha256 } of manifest.packs) {
      if (path.basename(file) !== file) throw new Error(`${file} is no file beside the manifest`)
      const bytes = isUrl(from) ? await bytesAt(new URL(file, from).href) : readFileSync(path.join(path.dirname(from), file))
      if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`${file} is not what the manifest says`)
      writeFileSync(path.join(work, file), bytes)
    }
    writeManifest(work, manifest)
    replace(out, work)
    log(`${manifest.packs.length} packs of ${manifest.made} copied: ${out}`)
    return manifest
  } catch (error) {
    rmSync(work, { recursive: true, force: true })
    throw error
  }
}

function writeManifest(dir: string, manifest: FoodPacks) {
  writeFileSync(path.join(dir, 'foods.json'), `${JSON.stringify(manifest, null, 1)}\n`)
  writeFileSync(path.join(dir, 'README.txt'), readme())
}

const readme = () => `Reference foods for Pumpernickel, made from public data. foods.json lists the files; each is gzipped lines of JSON.

${(['off', 'bls', 'usda'] as const)
  .map((source) => {
    const { credit, licence, changes } = packCredits[source]
    return `${source}-*.jsonl.gz\n${credit}\n${licence}\n${changes}\n`
  })
  .join('\n')}`

export async function buildFoodPacks(options: PacksOptions): Promise<FoodPacks> {
  const { countries = foodCountries, minRows = defaultMinRows, maxBytes = defaultMaxBytes, log = console.log } = options
  const previous = options.previous === undefined ? null : await manifestAt(options.previous)
  const made = new Date().toISOString().slice(0, 10)
  const out = path.resolve(options.out)
  const work = `${out}.new`
  rmSync(work, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })

  /** The path of a source, downloaded into the work folder if it is a URL, with its version. */
  async function fileOf(source: string, name: string, download = downloadTo) {
    if (!isUrl(source)) return { file: source, version: fileVersion(source) }
    const file = path.join(work, name)
    return { file, version: await download(file, source) }
  }
  function enough(source: RefSource, foods: number) {
    if (foods < minRows[source]) throw new Error(`Only ${foods} ${source} foods (expected at least ${minRows[source]})`)
  }
  const packs: FoodPack[] = []
  async function generic(source: 'bls' | 'usda', version: string, foods: AsyncIterable<RefFood>) {
    const pack = startPack(work, { source, made, version })
    for await (const food of foods) await pack.add(food)
    const ended = await pack.end()
    enough(source, ended.foods)
    packs.push(ended)
    log(`${source}: ${ended.foods} foods, ${ended.bytes} bytes`)
  }

  try {
    const bls = await fileOf(options.bls ?? blsDownloadUrl, 'bls-download')
    await generic('bls', bls.version, readBls(bls.file, path.join(work, 'bls-sheet')))
    const usda = await Promise.all((options.usda ?? usdaDownloadUrls).map((zip, i) => fileOf(zip, `usda-download-${i}`, downloadUsda)))
    const names = usda.map(({ version }) => version).join('; ')
    await generic(
      'usda',
      names,
      readUsda(
        usda.map(({ file }) => file),
        emptyUsdaStats(),
      ),
    )

    const { stream, version, size } = await openSource(options.off ?? offDownloadUrl)
    const products = new Map(countries.map(({ code }) => [code, startPack(work, { source: 'off', country: code, made, version })]))
    const stats = emptyOffStats()
    let lastLog = Date.now()
    for await (const { country, food } of readOffProducts(stream, countries, stats)) {
      await products.get(country.code)!.add(food)
      if (Date.now() - lastLog > 30_000) {
        lastLog = Date.now()
        log(`off: ${Math.round(stats.bytes / 1e6)}${size ? ` of ${Math.round(size / 1e6)}` : ''} MB read, ${stats.lines} products`)
      }
    }
    for (const { code, name } of countries) {
      const pack = await products.get(code)!.end()
      const last = previous?.packs.find(({ source, country }) => source === 'off' && country === code)
      if (last && !options.force && pack.foods < last.foods * 0.8)
        throw new Error(`Only ${pack.foods} foods for ${name}, the last packs have ${last.foods} (--force to accept)`)
      if (pack.foods < minRows.off) {
        rmSync(path.join(work, pack.file))
        log(`off: no pack for ${name}, only ${pack.foods} foods`)
        continue
      }
      packs.push(pack)
      log(`off: ${pack.foods} foods for ${name}, ${pack.bytes} bytes`)
    }
    if (!packs.some(({ source }) => source === 'off')) throw new Error('No country has enough products: is the export whole?')
    const codes = new Set(packs.map(({ country }) => country))
    const missing = options.force ? undefined : previous?.packs.find(({ country }) => !codes.has(country))
    if (missing) throw new Error(`No pack for ${foodCountry(missing.country).name} any more (--force to accept)`)
    const total = packs.reduce((sum, { bytes }) => sum + bytes, 0)
    if (total > maxBytes) throw new Error(`The packs are ${total} bytes together, the site may hold ${maxBytes} bytes of them`)

    for (const name of ['bls-download', 'bls-sheet', ...usda.map((_, i) => `usda-download-${i}`)]) rmSync(path.join(work, name), { force: true })
    const manifest: FoodPacks = { format: packFormat, made, packs }
    writeManifest(work, manifest)
    replace(out, work)
    log(`${packs.length} packs, ${Math.round(total / 1e6)} MB: ${out}`)
    return manifest
  } catch (error) {
    rmSync(work, { recursive: true, force: true })
    throw error
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      out: { type: 'string' },
      copy: { type: 'string' },
      previous: { type: 'string' },
      off: { type: 'string' },
      bls: { type: 'string' },
      usda: { type: 'string', multiple: true },
      country: { type: 'string', multiple: true },
      'max-mb': { type: 'string' },
      force: { type: 'boolean' },
    },
  })
  if (!values.out) throw new Error('--out: the folder the packs go to')
  const work =
    values.copy !== undefined
      ? copyFoodPacks({ from: values.copy, out: values.out })
      : buildFoodPacks({
          out: values.out,
          previous: values.previous,
          off: values.off,
          bls: values.bls,
          usda: values.usda,
          countries: values.country?.map((code) => foodCountry(code)),
          maxBytes: values['max-mb'] === undefined ? undefined : Number(values['max-mb']) * 1e6,
          force: values.force,
        })
  work.catch((error) => {
    console.error(`Food packs failed: ${(error as Error).message}`)
    process.exitCode = 1
  })
}
