// The first run: whether the welcome wizard is still to come (setup_done, a setting of the person's), what the app is
// used for, and adding starter content (training/starter.ts). GET/PUT /api/setup, POST /api/setup/starter.
// The wizard has a person's steps (everyone's, once: their language, units, profile, plan) and the instance's (the
// food data: its import is one for everyone). The instance's are an admin's, once for the instance: instanceSteps is
// true only for an admin, until an admin has finished the wizard (instance_setup_done, an instance setting).
import type { EntityManager } from '@mikro-orm/core'
import type { Express } from 'express'
import { Profile } from './body/profile.ts'
import { DiaryEntry } from './diary/index.ts'
import { requestEm } from './platform/request-em.ts'
import { userOf } from './platform/owner.ts'
import { getInstanceSetting, getSetting, setInstanceSetting, setSetting } from './settings/index.ts'
import { addStarter, isLibraryExercise, PlanNotEmpty, type StarterRequest } from './training/starter.ts'
import { isTemplateId } from '../shared/training/starter/templates.ts'
import { SetLog } from './training/log.ts'
import { Exercise } from './training/plan.ts'
import { User } from './platform/users.ts'
import { Weight } from './body/weight.ts'
import { t } from '../shared/i18n/index.ts'

/** What the app is used for, as picked in the wizard; it decides which steps follow and which tab opens first. */
export type Uses = { training: boolean; nutrition: boolean }

const isUses = (value: unknown): value is Uses =>
  typeof value === 'object' && value !== null && typeof (value as Uses).training === 'boolean' && typeof (value as Uses).nutrition === 'boolean'

/**
 * Once (db.ts, setup_checked): a database that is in use already (a profile, an exercise, a logged set, a
 * weigh-in or a diary entry) needs no setup, so its owner never sees the wizard.
 */
export async function markSetupDoneIfUsed(em: EntityManager) {
  const used =
    (await em.find(Profile, {}, { limit: 1 })).length ||
    (await em.find(Exercise, {}, { limit: 1 })).length ||
    (await em.find(SetLog, {}, { limit: 1 })).length ||
    (await em.find(Weight, {}, { limit: 1 })).length ||
    (await em.find(DiaryEntry, {}, { limit: 1 })).length
  if (used) await setSetting(em, 'setup_done', true)
}

/** Whether em's person is an admin (the instance's steps are theirs). */
const isAdmin = async (em: EntityManager) => (await em.findOne(User, { id: userOf(em) }, { fields: ['role'] }))?.role === 'admin'

/** Whether the wizard shows em's person the instance's steps: an admin, while no admin has finished it. */
async function instanceSteps(em: EntityManager) {
  return (await isAdmin(em)) && (await getInstanceSetting<boolean>(em, 'instance_setup_done')) !== true
}

/**
 * At start (db.ts), until it is known: an instance whose admin finished the wizard before the instance's steps were
 * told apart (instance_setup_done) has done them. em: the transaction's; adminEms: an EntityManager of each admin's.
 */
export async function markInstanceSetupDone(em: EntityManager, adminEms: EntityManager[]) {
  if ((await getInstanceSetting(em, 'instance_setup_done')) !== undefined) return
  for (const adminEm of adminEms) if ((await getSetting<boolean>(adminEm, 'setup_done')) === true) return setInstanceSetting(em, 'instance_setup_done', true)
}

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

  // Starter content: { template, library } (wizard, empty Plan), { exercises: [names] } (Add from library) or
  // { groups: true } (the standard groups). 409 when a template's days would go into a plan that has entries.
  app.post('/api/setup/starter', async (req, res) => {
    const { template, library, exercises, groups } = (req.body ?? {}) as Record<string, unknown>
    if (template !== undefined && !isTemplateId(template)) return res.status(400).json({ error: t().setup.noSuchTemplate })
    if (library !== undefined && typeof library !== 'boolean') return res.status(400).json({ error: 'library is true or false.' })
    if (groups !== undefined && typeof groups !== 'boolean') return res.status(400).json({ error: 'groups is true or false.' })
    if (exercises !== undefined && !(Array.isArray(exercises) && exercises.every(isLibraryExercise)))
      return res.status(400).json({ error: 'exercises are names from the library.' })
    try {
      res.json(await addStarter(requestEm(), { template, library, exercises, groups } as StarterRequest))
    } catch (error) {
      if (error instanceof PlanNotEmpty) return res.status(409).json({ error: error.message })
      throw error
    }
  })
}
