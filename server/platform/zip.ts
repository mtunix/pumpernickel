import { createReadStream } from 'node:fs'
import { open } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { createInflateRaw } from 'node:zlib'

export type ZipEntry = { name: string; method: number; compressedSize: number; size: number; dataOffset: number }

/**
 * Lists the files in a zip archive from its central directory. Enough for the BLS download and .xlsx files
 * (no zip64, no encryption), and it needs no dependency.
 */
export async function readZipEntries(path: string) {
  const file = await open(path)
  try {
    const { size } = await file.stat()
    const tail = Buffer.alloc(Math.min(size, 22 + 65535))
    await file.read(tail, 0, tail.length, size - tail.length)
    const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
    if (end < 0) throw new Error(`${path} is not a zip file`)
    const count = tail.readUInt16LE(end + 10)
    const directorySize = tail.readUInt32LE(end + 12)
    const directoryAt = tail.readUInt32LE(end + 16)
    // The directory lies in the file, before its end record. One said to be bigger (an upload of 22 bytes can claim
    // 4 GiB, which made node abort the process on reading it) is refused before anything is allocated or read.
    if (directoryAt + directorySize > size - tail.length + end) throw new Error(`${path}: broken zip directory`)
    const directory = Buffer.alloc(directorySize)
    await file.read(directory, 0, directory.length, directoryAt)

    const entries: ZipEntry[] = []
    const localHeader = Buffer.alloc(30)
    for (let i = 0, p = 0; i < count; i++) {
      if (directory.readUInt32LE(p) !== 0x02014b50) throw new Error(`${path}: broken zip directory`)
      const nameLength = directory.readUInt16LE(p + 28)
      const localOffset = directory.readUInt32LE(p + 42)
      // The data starts after the local header, whose extra field may differ from the directory's.
      await file.read(localHeader, 0, 30, localOffset)
      entries.push({
        name: directory.toString('utf8', p + 46, p + 46 + nameLength),
        method: directory.readUInt16LE(p + 10),
        compressedSize: directory.readUInt32LE(p + 20),
        size: directory.readUInt32LE(p + 24),
        dataOffset: localOffset + 30 + localHeader.readUInt16LE(26) + localHeader.readUInt16LE(28),
      })
      p += 46 + nameLength + directory.readUInt16LE(p + 30) + directory.readUInt16LE(p + 32)
    }
    return entries
  } finally {
    await file.close()
  }
}

/** The uncompressed content of one zip entry as a stream. */
export function openZipEntry(path: string, entry: ZipEntry): Readable {
  if (entry.compressedSize === 0) return Readable.from([])
  const raw = createReadStream(path, { start: entry.dataOffset, end: entry.dataOffset + entry.compressedSize - 1 })
  if (entry.method === 0) return raw
  if (entry.method !== 8) throw new Error(`${entry.name}: unsupported zip compression ${entry.method}`)
  const inflate = createInflateRaw()
  raw.on('error', (error) => inflate.destroy(error))
  return raw.pipe(inflate)
}

/** The content of one entry as text; throws beyond maxBytes unpacked (the size in the directory can lie). */
export async function readZipText(path: string, entry: ZipEntry, maxBytes = Infinity) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of openZipEntry(path, entry)) {
    size += chunk.length
    if (size > maxBytes) throw new Error(`${entry.name} is larger than ${maxBytes} bytes unpacked`)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}
