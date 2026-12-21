// The bands a person owns (/api/bands; bands.ts reads and writes them): the checks of a band sent
// (shared/training/bands.ts) and the statuses. No DELETE: a band is archived, and restored by archived false.
import type { Express } from 'express'
import { isBand } from '../../shared/training/bands.ts'
import { t } from '../../shared/i18n/index.ts'
import { requestEm } from '../platform/request-em.ts'
import { addBand, bandsOf, changeBand } from './bands.ts'

export function registerBandRoutes(app: Express) {
  app.get('/api/bands', async (_req, res) => {
    res.json(await bandsOf(requestEm()))
  })

  // A name another of the person's bands has: 400 (the database's unique key, app.ts's answer to it).
  app.post('/api/bands', async (req, res) => {
    if (!isBand(req.body)) return res.status(400).json({ error: t().training.band })
    res.status(201).json(await addBand(requestEm(), req.body))
  })

  // The whole band, archived included: a field missing or of another kind is 400, before the band is looked up.
  app.put('/api/bands/:id', async (req, res) => {
    if (!isBand(req.body) || typeof req.body.archived !== 'boolean') return res.status(400).json({ error: t().training.band })
    const band = await changeBand(requestEm(), req.params.id, req.body)
    if (!band) return res.status(404).json({ error: t().training.noSuchBand })
    res.json(band)
  })
}
