// The sources of the food data as the import (import.ts) and the packs (scripts/food-packs.ts) take them: a path or a
// URL, read as it comes or downloaded first, and its version (the file or URL, with its date).
import { createReadStream, createWriteStream, statSync } from 'node:fs'
import { basename } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { userAgent } from './live.ts'

export const isUrl = (source: string) => /^https?:\/\//.test(source)

async function download(url: string) {
  const response = await fetch(url, { headers: { 'User-Agent': userAgent } })
  if (!response.ok || !response.body) throw new Error(`Download of ${url} failed: HTTP ${response.status}`)
  const version = `${url} (${response.headers.get('last-modified') ?? 'no date'})`
  const size = Number(response.headers.get('content-length')) || null
  return { stream: Readable.fromWeb(response.body as ReadableStream), version, size }
}

/** Downloads url to the file path; returns its version. */
export async function downloadTo(path: string, url: string) {
  const { stream, version } = await download(url)
  await pipeline(stream, createWriteStream(path))
  return version
}

export function fileVersion(path: string) {
  return `${basename(path)} (${statSync(path).mtime.toUTCString()})`
}

/** A path or URL, read as it comes in; size when known. */
export async function openSource(source: string) {
  if (isUrl(source)) return download(source)
  return { stream: createReadStream(source) as Readable, version: fileVersion(source), size: statSync(source).size }
}
