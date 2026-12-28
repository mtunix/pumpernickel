// The first run's routes (setup.ts reads and writes it): GET/PUT /api/setup, the wizard's state and what the app is
// used for, and POST /api/setup/starter, the starter content; with the checks of what they are sent.
import type { EntityManager } from '@mikro-orm/core'
import type { Express } from 'express'
import { requestEm } from '../platform/request-em.ts'
import { getSetting, setInstanceSetting, setSetting } from '../settings/index.ts'
import { addStarter, isLibraryExercise, type StarterRequest } from '../training/index.ts'
import { isTemplateId, starterTemplates } from '../../shared/training/starter/templates.ts'
import { isWeekFor } from '../../shared/training/starter/week.ts'
import { t } from '../../shared/i18n/index.ts'
import { instanceSteps, isAdmin, type Uses } from './setup.ts'

const isUses = (value: unknown): value is Uses =>
  typeof value === 'object' && value !== null && typeof (value as Uses).training === 'boolean' && typeof (value as Uses).nutrition === 'boolean'

export function registerSetupRoutes(app: Express, options: { foodsStatus: () => Promise<unknown> }) {
  const setup = async (em: EntityManager) => ({
    needed: (await getSetting<boolean>(em, 'setup_done')) !== true,
    uses: (await getSetting<Uses>(em, 'uses')) ?? null,
    instanceSteps: await instanceSteps(em),
    foods: await options.foodsStatus(), // as /api/foods/status
  })

  app.get('/api/setup', async (_req, res) => {
    res.json(await setup(requestEm()))
  })

  // { done: true } once the wizard is finished or skipped (by an admin: the instance's steps too, for every admin);
  // { uses } when picked. Either may be left out.
  app.put('/api/setup', async (req, res) => {
    const { done, uses } = req.body ?? {}
    if (done !== undefined && done !== true) return res.status(400).json({ error: 'done can only be true.' })
    if (uses !== undefined && !isUses(uses)) return res.status(400).json({ error: 'uses is { training, nutrition }, each true or false.' })
    const em = requestEm()
    if (uses) await setSetting(em, 'uses', { training: uses.training, nutrition: uses.nutrition })
    if (done) await setSetting(em, 'setup_done', true)
    if (done && (await isAdmin(em))) await setInstanceSetting(em, 'instance_setup_done', true)
    res.json(await setup(em))
  })

  // Starter content: { template, week, library } (wizard, empty Plan), { exercises: [ids] } (Add from library; or their names,
  // which an app still open on a version before the ids sends) or { groups: true } (the standard groups). 409 when a
  // template's days would go into a plan that has entries.
  app.post('/api/setup/starter', async (req, res) => {
    const { template, week, library, exercises, groups } = (req.body ?? {}) as Record<string, unknown>
    if (template !== undefined && !isTemplateId(template)) return res.status(400).json({ error: t().setup.noSuchTemplate })
    const plan = starterTemplates.find(({ id }) => id === template)
    if (week !== undefined && !(plan && isWeekFor(plan, week)))
      return res
        .status(400)
        .json({ error: 'week is { days, climbing }: a weekday (1 to 7) for each workout of the template, and its climbing days and minutes.' })
    if (library !== undefined && typeof library !== 'boolean') return res.status(400).json({ error: 'library is true or false.' })
    if (groups !== undefined && typeof groups !== 'boolean') return res.status(400).json({ error: 'groups is true or false.' })
    if (exercises !== undefined && !(Array.isArray(exercises) && exercises.every(isLibraryExercise)))
      return res.status(400).json({ error: 'exercises are ids from the library.' })
    const added = await addStarter(requestEm(), { template, week, library, exercises, groups } as StarterRequest)
    if ('refused' in added) return res.status(409).json({ error: t().setup.planNotEmpty })
    res.json(added)
  })
}
