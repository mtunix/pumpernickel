// Builds ONT export zips from fixtures/json or fixtures/csv for the tests (deflated, like ONT's ZipEncoder).
// `node server/import-ont/fixture-zip.ts json out.zip` writes one to try the import in the app.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'

/** A zip of the given files (no zip64), enough for readZipEntries. */
export function zipFiles(files: Record<string, string | Buffer>) {
  const locals: Buffer[] = []
  const directory: Buffer[] = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content)
    const packed = deflateRawSync(data)
    const fileName = Buffer.from(name)
    const header = Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(8, 8) // deflate
    header.writeUInt32LE(crc32(data), 14)
    header.writeUInt32LE(packed.length, 18)
    header.writeUInt32LE(data.length, 22)
    header.writeUInt16LE(fileName.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(crc32(data), 16)
    central.writeUInt32LE(packed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(fileName.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(header, fileName, packed)
    directory.push(central, fileName)
    offset += header.length + fileName.length + packed.length
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(directory.length / 2, 8)
  end.writeUInt16LE(directory.length / 2, 10)
  end.writeUInt32LE(size, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, ...directory, end])
}

export function fixtureFiles(format: 'json' | 'csv') {
  const dir = join(import.meta.dirname, 'fixtures', format)
  return Object.fromEntries(readdirSync(dir).map((name) => [name, readFileSync(join(dir, name), 'utf8')]))
}

export function ontFixtureZip(format: 'json' | 'csv' = 'json') {
  return zipFiles(fixtureFiles(format))
}

if (process.argv[1] === import.meta.filename) {
  writeFileSync(process.argv[3] ?? 'opennutritracker-export.zip', ontFixtureZip(process.argv[2] === 'csv' ? 'csv' : 'json'))
}
