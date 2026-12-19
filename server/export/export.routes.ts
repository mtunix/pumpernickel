// GET /api/export.json: the person's data as a file to download (export.ts reads it, and says what it holds).
import type { Express } from 'express'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { requestEm } from '../platform/request-em.ts'
import { exportData } from './export.ts'

export function registerExportRoutes(app: Express) {
  app.get('/api/export.json', async (_req, res) => {
    const data = await exportData(requestEm() as SqlEntityManager)
    res.attachment(`training-${new Date().toISOString().slice(0, 10)}.json`).send(JSON.stringify(data, null, 2))
  })
}
