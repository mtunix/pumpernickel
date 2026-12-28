import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readZipEntries } from './zip.ts'

/** A "zip" of only its end record, saying the central directory has size bytes at offset 0. */
function endRecordOnly(size: number) {
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8) // entries on this disk
  end.writeUInt16LE(1, 10) // entries
  end.writeUInt32LE(size, 12)
  end.writeUInt32LE(0, 16)
  return end
}

test('a central directory that claims more than the file has is refused, without reading it', async () => {
  // (An upload of 22 bytes, POST /api/import/ont: the 4 GiB it claims made node abort the whole server.)
  const dir = await mkdtemp(join(tmpdir(), 'zip-test-'))
  try {
    for (const size of [0xffffffff, 0x80000000, 0x7fffffff, 23]) {
      const path = join(dir, `${size}.zip`)
      await writeFile(path, endRecordOnly(size))
      await expect(readZipEntries(path)).rejects.toThrow('broken zip directory')
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
