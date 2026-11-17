// POST /api/import/ont?dryRun=1 (the summary) and POST /api/import/ont?diary=&weights=&activities=&markComplete=
// (the import). The body is the export zip itself (Content-Type application/zip), so no multipart parser is needed.
import express, { type Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { planImport, runImport, type Choice } from './import.ts'
import { OntFormatError, parseOntExport, readZip } from './ont.ts'

export const uploadLimit = '64mb' // ONT exports are small; photos (JSON bundle) can make them bigger

const choice = (value: unknown): Choice => (value === 'replace' ? 'replace' : 'skip')

export function registerOntImportRoutes(app: Express, db: DatabaseSync) {
  const zipBody = express.raw({ type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'], limit: uploadLimit })

  app.post('/api/import/ont', zipBody, async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.status(400).json({ error: 'Send the export zip as the body.' })
    try {
      const data = parseOntExport(await readZip(req.body))
      if (req.query.dryRun) return res.json(planImport(db, data))
      const options = {
        diary: choice(req.query.diary),
        weights: choice(req.query.weights),
        activities: choice(req.query.activities),
        markComplete: req.query.markComplete === '1' || req.query.markComplete === 'true',
      }
      res.json({ ...runImport(db, data, options), plan: planImport(db, data) })
    } catch (error) {
      if (error instanceof OntFormatError) return res.status(400).json({ error: error.message })
      throw error
    }
  })
}
