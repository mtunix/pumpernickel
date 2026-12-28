// Builds foods.db for the food country: the Open Food Facts products sold there, plus its generic foods: BLS 4.0 for
// Germany, USDA FoodData Central for the English-speaking countries (see docs/reference/food-data.md, "Food data").
//   node server/food-data/import.ts [--country XX] [--bls path|url|keep] [--usda path|url|keep …] [--off path|url|keep]
//                               [--out path] [--force]
// The country: --country, else the one picked in the app (training.db at DB_PATH), else FOOD_COUNTRY, else DE.
// Without --bls/--usda/--off the official downloads are used (--usda can be given once per zip). "keep" copies that
// source from the current foods.db (only when that was built for the same country).
// Writes <out>.new and renames it over <out> only when everything worked and the row counts look right.
import { createReadStream, createWriteStream, existsSync, renameSync, statSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { basename } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { parseArgs } from 'node:util'
import { blsDownloadUrl, readBls } from './bls.ts'
import { foodCountry, type FoodCountry } from './countries.ts'
import { importFoodCountry } from './import-country.ts'
import { createFoodsWriter, type FoodsWriter } from './database-writer.ts'
import { countryOfMeta, readMeta } from './database.ts'
import type { RefSource } from '../../shared/food-data/item.ts'
import { userAgent } from './live.ts'
import { emptyOffStats, offDownloadUrl, readOffCsv } from './off-export.ts'
import { defaultFoodsDbPath } from './store.ts'
import { emptyUsdaStats, readUsda, usdaDownloadUrls } from './usda.ts'

export type ImportOptions = {
  out: string
  country?: FoodCountry // default Germany
  bls?: string // path, URL or "keep"; default the download. Only for a country with BLS as its generic foods.
  usda?: string | string[] // "keep", or the zips (paths or URLs); default the two downloads. Only for a USDA country.
  off: string
  minRows?: { bls?: number; usda?: number; off?: number }
  allowTruncated?: boolean // accept a cut-off OFF file (development)
  force?: boolean // swap in even after a big drop in rows since the last import
  log?: (message: string) => void
  progress?: (progress: ImportProgress) => void // for a caller that shows it (e.g. the app running the import)
}

// Where the import is: at the start of each stage, then about once a second while the OFF export is read
// (bytes of the gzipped download; totalBytes when the server or the file says).
export type ImportProgress = {
  stage: 'bls' | 'usda' | 'off' | 'index' | 'done'
  bytes?: number
  totalBytes?: number | null
  products?: number // OFF lines read
  kept?: number // OFF products kept
}

// Fewer rows than this means a broken download or a changed format: the old foods.db stays. The OFF floor is small,
// so a country with few products can be imported; a re-import for the same country also has the 80 % check below.
const defaultMinRows = { bls: 5000, usda: 5000, off: 100 }

const isUrl = (source: string) => /^https?:\/\//.test(source)

async function download(url: string) {
  const response = await fetch(url, { headers: { 'User-Agent': userAgent } })
  if (!response.ok || !response.body) throw new Error(`Download of ${url} failed: HTTP ${response.status}`)
  const version = `${url} (${response.headers.get('last-modified') ?? 'no date'})`
  const size = Number(response.headers.get('content-length')) || null
  return { stream: Readable.fromWeb(response.body as ReadableStream), version, size }
}

/** Downloads url to the file path; returns its version. */
async function downloadTo(path: string, url: string) {
  const { stream, version } = await download(url)
  await pipeline(stream, createWriteStream(path))
  return version
}

function fileVersion(path: string) {
  return `${basename(path)} (${statSync(path).mtime.toUTCString()})`
}

/** What the import of each source works with. */
type Job = {
  options: ImportOptions
  country: FoodCountry
  writer: FoodsWriter
  log: (message: string) => void
  progress: (progress: ImportProgress) => void
}

/** The BLS, from its download or a file. Returns its meta. */
async function importBls(job: Job): Promise<Record<string, string>> {
  const { options, country, writer, log } = job
  const source = options.bls ?? blsDownloadUrl
  job.progress({ stage: 'bls' })
  if (source === 'keep') {
    const meta = writer.copySource(options.out, 'bls', country.code)
    log(`BLS: kept ${writer.count('bls')} foods from ${options.out}`)
    return meta
  }
  const downloading = isUrl(source)
  const path = downloading ? `${options.out}.bls-download` : source
  try {
    const version = downloading ? await downloadTo(path, source) : fileVersion(path)
    for await (const food of readBls(path, `${options.out}.bls-sheet`)) writer.add(food)
    const rows = String(writer.count('bls'))
    log(`BLS: ${rows} foods (${version})`)
    return { bls_version: version, bls_rows: rows }
  } finally {
    if (downloading) await rm(path, { force: true })
  }
}

/** USDA FoodData Central: SR Legacy and Foundation Foods, two zips of 10 MB together. Returns its meta. */
async function importUsda(job: Job): Promise<Record<string, string>> {
  const { options, country, writer, log } = job
  const zips = typeof options.usda === 'string' ? [options.usda] : options.usda?.length ? options.usda : usdaDownloadUrls
  job.progress({ stage: 'usda' })
  if (zips[0] === 'keep') {
    const meta = writer.copySource(options.out, 'usda', country.code)
    log(`USDA: kept ${writer.count('usda')} foods from ${options.out}`)
    return meta
  }
  const downloads: string[] = []
  try {
    const files: string[] = []
    const versions: string[] = []
    for (const zip of zips) {
      if (isUrl(zip)) {
        const path = `${options.out}.usda-download-${downloads.length}`
        downloads.push(path)
        versions.push(await downloadTo(path, zip))
        files.push(path)
      } else {
        files.push(zip)
        versions.push(fileVersion(zip))
      }
    }
    const stats = emptyUsdaStats()
    for await (const food of readUsda(files, stats)) writer.add(food)
    const version = versions.join('; ')
    const rows = String(writer.count('usda'))
    log(`USDA: ${rows} foods (${version}); ${stats.withoutEnergy} without energy left out, ` + `${stats.sameName} names in both datasets kept once`)
    return { usda_version: version, usda_rows: rows }
  } finally {
    for (const path of downloads) await rm(path, { force: true })
  }
}

/** Open Food Facts, read as it comes in (it is never stored as a whole). Returns its meta. */
async function importOff(job: Job): Promise<Record<string, string>> {
  const { options, country, writer, log, progress } = job
  progress({ stage: 'off' })
  if (options.off === 'keep') {
    const meta = writer.copySource(options.out, 'off', country.code)
    log(`OFF: kept ${writer.count('off')} products from ${options.out}`)
    return meta
  }
  const { stream, version, size } = isUrl(options.off)
    ? await download(options.off)
    : { stream: createReadStream(options.off), version: fileVersion(options.off), size: statSync(options.off).size }
  const stats = emptyOffStats()
  let lastLog = Date.now()
  let lastProgress = Date.now()
  for await (const food of readOffCsv(stream, country, stats, options.allowTruncated)) {
    writer.add(food)
    if (Date.now() - lastProgress > 1000) {
      lastProgress = Date.now()
      progress({ stage: 'off', bytes: stats.bytes, totalBytes: size, products: stats.lines, kept: stats.kept })
    }
    if (Date.now() - lastLog > 30_000) {
      lastLog = Date.now()
      log(`OFF: ${Math.round(stats.bytes / 1e6)} MB read, ${stats.lines} products, ${stats.kept} kept`)
    }
  }
  const rows = String(writer.count('off'))
  log(
    `OFF: ${stats.lines} products read, ${stats.inCountry} sold in ${country.name}, ${rows} with kcal kept` +
      (stats.malformed ? `, ${stats.malformed} malformed lines skipped` : '') +
      (stats.truncated ? ' (file was cut off: development only)' : ''),
  )
  return { off_version: version, off_rows: rows }
}

/** Throws when source has fewer rows than a good import has, or far fewer than the last one for the same country. */
function checkRows({ options, country, writer }: Job, source: RefSource, previous: ReturnType<typeof readPrevious>) {
  const count = writer.count(source)
  const least = options.minRows?.[source] ?? defaultMinRows[source]
  if (count < least) throw new Error(`Only ${count} ${source} rows (expected at least ${least})`)
  // A big drop since the last import is more likely a broken export than products leaving the market
  // (unless the last import was for another country).
  if (previous?.country === country.code && !options.force && count < previous[source] * 0.8) {
    throw new Error(`Only ${count} ${source} rows, the current foods.db has ${previous[source]} (--force to accept)`)
  }
}

export async function importFoods(options: ImportOptions) {
  const { out, log = console.log, progress = () => {} } = options
  const country = options.country ?? foodCountry()
  if (options.bls && country.generic !== 'bls') {
    throw new Error(`BLS is only used when the food country is Germany, not ${country.name} (leave out --bls)`)
  }
  if (options.usda?.length && country.generic !== 'usda') {
    throw new Error(`USDA is only used for English-speaking food countries, not ${country.name} (leave out --usda)`)
  }
  const started = Date.now()
  const temporary = `${out}.new`
  const previous = existsSync(out) ? readPrevious(out) : null
  const writer = createFoodsWriter(temporary)
  const job: Job = { options, country, writer, log, progress }
  const meta: Record<string, string> = { imported_at: new Date().toISOString(), country: country.code }
  log(`Food country: ${country.name} (${country.code})`)
  try {
    // The generic foods of the country (countries.ts): BLS for Germany, USDA for the English-speaking countries.
    if (country.generic === 'bls') Object.assign(meta, await importBls(job))
    else log(`BLS: not used for ${country.name}`)
    if (country.generic === 'usda') Object.assign(meta, await importUsda(job))
    Object.assign(meta, await importOff(job))

    if (country.generic) checkRows(job, country.generic, previous)
    checkRows(job, 'off', previous)
    const counts = { bls: writer.count('bls'), usda: writer.count('usda'), off: writer.count('off') }
    log('Building the search index…')
    progress({ stage: 'index' })
    writer.finish(meta)
    renameSync(temporary, out)
    log(`Done in ${Math.round((Date.now() - started) / 1000)} s: ${out}`)
    progress({ stage: 'done' })
    return counts
  } catch (error) {
    writer.abort()
    throw error
  }
}

function readPrevious(path: string) {
  try {
    const db = new DatabaseSync(path, { readOnly: true })
    const meta = readMeta(db)
    db.close()
    const rows = (source: RefSource) => Number(meta[`${source}_rows`] ?? 0)
    return { country: countryOfMeta(meta), bls: rows('bls'), usda: rows('usda'), off: rows('off') }
  } catch {
    return null // unreadable: replace it
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      country: { type: 'string' },
      bls: { type: 'string' },
      usda: { type: 'string', multiple: true },
      off: { type: 'string', default: offDownloadUrl },
      out: { type: 'string', default: defaultFoodsDbPath() },
      'allow-truncated': { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      'min-bls': { type: 'string' },
      'min-usda': { type: 'string' },
      'min-off': { type: 'string' },
    },
  })
  let country: FoodCountry
  try {
    const trainingDbPath = process.env.DB_PATH || 'data/training.db' // as server/main.ts
    const chosen = importFoodCountry({ flag: values.country, trainingDbPath, env: process.env.FOOD_COUNTRY })
    country = chosen.country
    const from = { flag: '--country', stored: 'the app setting', env: 'FOOD_COUNTRY', default: 'the default' }[chosen.from]
    console.log(`Food country taken from ${from}`)
  } catch (error) {
    console.error(`Food import failed: ${(error as Error).message}`)
    process.exit(1)
  }
  importFoods({
    out: values.out,
    country,
    bls: values.bls,
    usda: values.usda,
    off: values.off,
    allowTruncated: values['allow-truncated'],
    force: values.force,
    minRows: {
      bls: Number(values['min-bls'] ?? defaultMinRows.bls),
      usda: Number(values['min-usda'] ?? defaultMinRows.usda),
      off: Number(values['min-off'] ?? defaultMinRows.off),
    },
  }).catch((error) => {
    console.error(`Food import failed: ${error.message}`)
    process.exitCode = 1
  })
}
