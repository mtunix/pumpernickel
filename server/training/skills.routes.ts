// The skills' routes (/api/skills; skills.ts reads and follows them): how far one is in each, and which ones one follows.
import type { Express, Response } from 'express'
import { t } from '../../shared/i18n/index.ts'
import { skillOf } from '../../shared/training/skills/graph.ts'
import { requestEm } from '../platform/request-em.ts'
import { followSkill, skillAsked, skillsOf } from './skills.ts'

const noSuchSkill = (res: Response) => res.status(404).json({ error: t().training.noSuchSkill })

export function registerSkillRoutes(app: Express) {
  // Every skill there is, followed or not.
  app.get('/api/skills', async (_req, res) => {
    res.json(await skillsOf(requestEm()))
  })

  app.get('/api/skills/:id', async (req, res) => {
    const skill = skillOf(req.params.id)
    if (!skill) return noSuchSkill(res)
    res.json(await skillAsked(requestEm(), skill))
  })

  // Followed (PUT) or no longer (DELETE); asked again, nothing changes. Neither the plan nor the log changes with it.
  for (const [method, follow] of [
    ['put', true],
    ['delete', false],
  ] as const)
    app[method]('/api/skills/:id/followed', async (req, res) => {
      const skill = skillOf(req.params.id)
      if (!skill) return noSuchSkill(res)
      await followSkill(requestEm(), skill, follow)
      res.status(204).end()
    })
}
