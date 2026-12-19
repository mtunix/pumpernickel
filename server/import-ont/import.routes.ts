// POST /api/import/ont?dryRun=1 (the summary) and POST /api/import/ont?diary=&weights=&activities=&markComplete=
// (the import). The body is the export zip itself (Content-Type application/zip), so no multipart parser is needed.
// It is streamed into a temporary file, never held in memory as a whole (the container has 256 MB).
import type { Express, Request } from 'express'
import { createWriteStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { requestEm } from '../platform/request-em.ts'
import { planImport, runImport, type Choice } from './import.ts'
import { OntFormatError, parseOntExport, readZip } from './ont.ts'
import { t } from '../../shared/i18n/index.ts'

export const uploadLimit = 64 * 1024 * 1024 // ONT exports are small; photos (JSON bundle) can make them bigger (only on disk)
const zipTypes = ['application/zip', 'application/x-zip-compressed', 'application/octet-stream']

const choice = (value: unknown): Choice => (value === 'replace' ? 'replace' : 'skip')

class TooLarge extends Error {}

/** Writes the request body to path; returns its size. Throws TooLarge beyond uploadLimit. */
async function saveBody(req: Request, path: string) {
  let size = 0
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length
      done(size > uploadLimit ? new TooLarge() : null, chunk)
    },
  })
  await pipeline(req, count, createWriteStream(path))
  return size
}

export function registerOntImportRoutes(app: Express) {
  app.post('/api/import/ont', async (req, res) => {
    const type = (req.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
    if (!zipTypes.includes(type)) return res.status(400).json({ error: t().ont.sendZip })
    if (Number(req.get('Content-Length') ?? 0) > uploadLimit) return res.status(413).json({ error: t().ont.tooLarge(uploadLimit / 1024 / 1024) })
    const dir = await mkdtemp(join(tmpdir(), 'ont-import-'))
    try {
      const path = join(dir, 'export.zip')
      if ((await saveBody(req, path)) === 0) return res.status(400).json({ error: t().ont.sendZip })
      const data = parseOntExport(await readZip(path))
      const em = requestEm()
      if (req.query.dryRun) return res.json(await planImport(em, data))
      const options = {
        diary: choice(req.query.diary),
        weights: choice(req.query.weights),
        activities: choice(req.query.activities),
        markComplete: req.query.markComplete === '1' || req.query.markComplete === 'true',
      }
      res.json({ ...(await runImport(em, data, options)), plan: await planImport(em, data) })
    } catch (error) {
      if (error instanceof OntFormatError) return res.status(400).json({ error: error.message })
      if (error instanceof TooLarge) return res.status(413).json({ error: t().ont.tooLarge(uploadLimit / 1024 / 1024) })
      throw error
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
}
