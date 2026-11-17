// Builds foods.db from BLS 4.0 and the Open Food Facts products sold in Germany (see README, "Food data").
//   node server/foods/import.ts [--bls path|url|keep] [--off path|url|keep] [--out path] [--force]
// Without --bls/--off the official downloads are used. "keep" copies that source from the current foods.db.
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
import { createFoodsWriter, readMeta } from './database.ts'
import { userAgent } from './live.ts'
import { offDownloadUrl, readOffCsv, type OffStats } from './off.ts'
import { defaultFoodsDbPath } from './store.ts'

export type ImportOptions = {
  out: string
  bls: string // path, URL or "keep"
  off: string
  minRows?: { bls: number; off: number }
  allowTruncated?: boolean // accept a cut-off OFF file (development)
  force?: boolean // swap in even after a big drop in rows since the last import
  log?: (message: string) => void
}

// Fewer rows than this means a broken download or a changed format: the old foods.db stays.
const defaultMinRows = { bls: 5000, off: 50000 }

const isUrl = (source: string) => /^https?:\/\//.test(source)

async function download(url: string) {
  const response = await fetch(url, { headers: { 'User-Agent': userAgent } })
  if (!response.ok || !response.body) throw new Error(`Download of ${url} failed: HTTP ${response.status}`)
  const version = `${url} (${response.headers.get('last-modified') ?? 'no date'})`
  return { stream: Readable.fromWeb(response.body as ReadableStream), version }
}

function fileVersion(path: string) {
  return `${basename(path)} (${statSync(path).mtime.toUTCString()})`
}

export async function importFoods(options: ImportOptions) {
  const { out, log = console.log } = options
  const minRows = options.minRows ?? defaultMinRows
  const started = Date.now()
  const temporary = `${out}.new`
  const previous = existsSync(out) ? readPreviousCounts(out) : null
  const writer = createFoodsWriter(temporary)
  const meta: Record<string, string> = { imported_at: new Date().toISOString() }
  try {
    // BLS
    if (options.bls === 'keep') {
      Object.assign(meta, writer.copySource(out, 'bls'))
      log(`BLS: kept ${writer.count('bls')} foods from ${out}`)
    } else {
      const downloading = isUrl(options.bls)
      const path = downloading ? `${out}.bls-download` : options.bls
      try {
        if (downloading) {
          const { stream, version } = await download(options.bls)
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

    // Open Food Facts
    if (options.off === 'keep') {
      Object.assign(meta, writer.copySource(out, 'off'))
      log(`OFF: kept ${writer.count('off')} products from ${out}`)
    } else {
      const { stream, version } = isUrl(options.off)
        ? await download(options.off)
        : { stream: createReadStream(options.off), version: fileVersion(options.off) }
      meta.off_version = version
      const stats: OffStats = { bytes: 0, lines: 0, germany: 0, kept: 0, malformed: 0, truncated: false }
      let lastLog = Date.now()
      for await (const food of readOffCsv(stream, stats, options.allowTruncated)) {
        writer.add(food)
        if (Date.now() - lastLog > 30_000) {
          lastLog = Date.now()
          log(`OFF: ${Math.round(stats.bytes / 1e6)} MB read, ${stats.lines} products, ${stats.kept} kept`)
        }
      }
      meta.off_rows = String(writer.count('off'))
      log(
        `OFF: ${stats.lines} products read, ${stats.germany} sold in Germany, ${meta.off_rows} with kcal kept` +
          (stats.malformed ? `, ${stats.malformed} malformed lines skipped` : '') +
          (stats.truncated ? ' (file was cut off: development only)' : ''),
      )
    }

    for (const source of ['bls', 'off'] as const) {
      const count = writer.count(source)
      if (count < minRows[source]) throw new Error(`Only ${count} ${source} rows (expected at least ${minRows[source]})`)
      // A big drop since the last import is more likely a broken export than products leaving the market.
      if (previous && !options.force && count < previous[source] * 0.8) {
        throw new Error(`Only ${count} ${source} rows, the current foods.db has ${previous[source]} (--force to accept)`)
      }
    }
    log('Building the search index…')
    writer.finish(meta)
    renameSync(temporary, out)
    log(`Done in ${Math.round((Date.now() - started) / 1000)} s: ${out}`)
    return { bls: Number(meta.bls_rows), off: Number(meta.off_rows) }
  } catch (error) {
    writer.abort()
    throw error
  }
}

function readPreviousCounts(path: string) {
  try {
    const db = new DatabaseSync(path, { readOnly: true })
    const meta = readMeta(db)
    db.close()
    return { bls: Number(meta.bls_rows ?? 0), off: Number(meta.off_rows ?? 0) }
  } catch {
    return null // unreadable: replace it
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      bls: { type: 'string', default: blsDownloadUrl },
      off: { type: 'string', default: offDownloadUrl },
      out: { type: 'string', default: defaultFoodsDbPath() },
      'allow-truncated': { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      'min-bls': { type: 'string' },
      'min-off': { type: 'string' },
    },
  })
  importFoods({
    out: values.out,
    bls: values.bls,
    off: values.off,
    allowTruncated: values['allow-truncated'],
    force: values.force,
    minRows: {
      bls: Number(values['min-bls'] ?? defaultMinRows.bls),
      off: Number(values['min-off'] ?? defaultMinRows.off),
    },
  }).catch((error) => {
    console.error(`Food import failed: ${error.message}`)
    process.exitCode = 1
  })
}
