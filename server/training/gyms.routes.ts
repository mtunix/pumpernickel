// The gyms a person boulders in and their colours (/api/gyms; gyms.ts reads and writes them): the checks of a gym sent
// (shared/training/climbs.ts) and the statuses. No DELETE: gyms and colours are archived, and restored by archived false.
import type { Express } from 'express'
import { isGym } from '../../shared/training/climbs.ts'
import { t } from '../../shared/i18n/index.ts'
import { requestEm } from '../platform/request-em.ts'
import { addGym, changeGym, gymsOf } from './gyms.ts'

export function registerGymRoutes(app: Express) {
  app.get('/api/gyms', async (_req, res) => {
    res.json(await gymsOf(requestEm()))
  })

  // A name another of the person's gyms has: 400 (the database's unique key, app.ts's answer to it).
  app.post('/api/gyms', async (req, res) => {
    if (!isGym(req.body)) return res.status(400).json({ error: t().training.gym })
    res.status(201).json(await addGym(requestEm(), req.body))
  })

  // The whole gym, archived included, its own and each colour's; so a list that leaves it out restores nothing.
  app.put('/api/gyms/:id', async (req, res) => {
    const whole = isGym(req.body) && [req.body, ...req.body.colours].every((part) => typeof part.archived === 'boolean')
    if (!whole) return res.status(400).json({ error: t().training.gym })
    const gym = await changeGym(requestEm(), req.params.id, req.body)
    if (!gym) return res.status(404).json({ error: t().training.noSuchGym })
    if (gym === 'changed') return res.status(409).json({ error: t().training.gymChanged })
    res.json(gym)
  })
}
