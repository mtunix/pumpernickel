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
import { importFoodCountry } from './country.ts'
import { countryOfMeta, createFoodsWriter, readMeta } from './database.ts'
import type { RefSource } from '../../shared/food-data/item.ts'
import { userAgent } from './live.ts'
import { emptyOffStats, offDownloadUrl, readOffCsv } from './off.ts'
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

function fileVersion(path: string) {
  return `${basename(path)} (${statSync(path).mtime.toUTCString()})`
}

export async function importFoods(options: ImportOptions) {
  const { out, log = console.log, progress = () => {} } = options
  const country = options.country ?? foodCountry()
  const minRows = { ...defaultMinRows, ...options.minRows }
  // The generic foods of the country (countries.ts): BLS for Germany, USDA for the English-speaking countries.
  const sources: RefSource[] = country.generic ? [country.generic, 'off'] : ['off']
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
  const meta: Record<string, string> = { imported_at: new Date().toISOString(), country: country.code }
  log(`Food country: ${country.name} (${country.code})`)
  try {
    // BLS
    const bls = options.bls ?? blsDownloadUrl
    if (country.generic === 'bls') progress({ stage: 'bls' })
    if (country.generic !== 'bls') {
      log(`BLS: not used for ${country.name}`)
    } else if (bls === 'keep') {
      Object.assign(meta, writer.copySource(out, 'bls', country.code))
      log(`BLS: kept ${writer.count('bls')} foods from ${out}`)
    } else {
      const downloading = isUrl(bls)
      const path = downloading ? `${out}.bls-download` : bls
      try {
        if (downloading) {
          const { stream, version } = await download(bls)
          await pipeline(stream, createWriteStream(path))
          meta.bls_version = version
        } else meta.bls_version = fileVersion(path)
        for await (const food of readBls(path, `${out}.bls-sheet`)) writer.add(food)
      } finally {
        if (downloading) await rm(path, { force: true })
      }
      meta.bls_rows = String(writer.count('bls'))
      log(`BLS: ${meta.bls_rows} foods (${meta.bls_version})`)
    }

    // USDA FoodData Central: SR Legacy and Foundation Foods, two zips of 10 MB together
    if (country.generic === 'usda') {
      progress({ stage: 'usda' })
      const usda = typeof options.usda === 'string' ? [options.usda] : options.usda?.length ? options.usda : usdaDownloadUrls
      if (usda[0] === 'keep') {
        Object.assign(meta, writer.copySource(out, 'usda', country.code))
        log(`USDA: kept ${writer.count('usda')} foods from ${out}`)
      } else {
        const downloads: string[] = []
        try {
          const files: string[] = []
          const versions: string[] = []
          for (const zip of usda) {
            if (isUrl(zip)) {
              const path = `${out}.usda-download-${downloads.length}`
              downloads.push(path)
              const { stream, version } = await download(zip)
              await pipeline(stream, createWriteStream(path))
              files.push(path)
              versions.push(version)
            } else {
              files.push(zip)
              versions.push(fileVersion(zip))
            }
          }
          const stats = emptyUsdaStats()
          for await (const food of readUsda(files, stats)) writer.add(food)
          meta.usda_version = versions.join('; ')
          meta.usda_rows = String(writer.count('usda'))
          log(
            `USDA: ${meta.usda_rows} foods (${meta.usda_version}); ${stats.withoutEnergy} without energy left out, ` +
              `${stats.sameName} names in both datasets kept once`,
          )
        } finally {
          for (const path of downloads) await rm(path, { force: true })
        }
      }
    }

    // Open Food Facts
    progress({ stage: 'off' })
    if (options.off === 'keep') {
      Object.assign(meta, writer.copySource(out, 'off', country.code))
      log(`OFF: kept ${writer.count('off')} products from ${out}`)
    } else {
      const { stream, version, size } = isUrl(options.off)
        ? await download(options.off)
        : { stream: createReadStream(options.off), version: fileVersion(options.off), size: statSync(options.off).size }
      meta.off_version = version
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
      meta.off_rows = String(writer.count('off'))
      log(
        `OFF: ${stats.lines} products read, ${stats.inCountry} sold in ${country.name}, ${meta.off_rows} with kcal kept` +
          (stats.malformed ? `, ${stats.malformed} malformed lines skipped` : '') +
          (stats.truncated ? ' (file was cut off: development only)' : ''),
      )
    }

    for (const source of sources) {
      const count = writer.count(source)
      if (count < minRows[source]) throw new Error(`Only ${count} ${source} rows (expected at least ${minRows[source]})`)
      // A big drop since the last import is more likely a broken export than products leaving the market
      // (unless the last import was for another country).
      if (previous?.country === country.code && !options.force && count < previous[source] * 0.8) {
        throw new Error(`Only ${count} ${source} rows, the current foods.db has ${previous[source]} (--force to accept)`)
      }
    }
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
    const trainingDbPath = process.env.DB_PATH ?? 'data/training.db' // as server/main.ts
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
