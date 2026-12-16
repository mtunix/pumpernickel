// The first run: whether the welcome wizard is still to come (setup_done in app_settings), what the app is used for,
// and adding starter content (starter/). GET/PUT /api/setup, POST /api/setup/starter.
import type { EntityManager } from '@mikro-orm/core'
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { Profile } from './body.ts'
import { DiaryEntry } from './diary/diary.ts'
import { requestEm } from './request-em.ts'
import { getSetting, setSetting } from './settings.ts'
import { addStarter, isLibraryExercise, PlanNotEmpty, type StarterRequest } from './starter/starter.ts'
import { isTemplateId } from './starter/templates.ts'
import { SetLog } from './training/log.ts'
import { Exercise } from './training/plan.ts'
import { Weight } from './weight.ts'
import { t } from './i18n/index.ts'

/** What the app is used for, as picked in the wizard; it decides which steps follow and which tab opens first. */
export type Uses = { training: boolean; nutrition: boolean }

const isUses = (value: unknown): value is Uses =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Uses).training === 'boolean' &&
  typeof (value as Uses).nutrition === 'boolean'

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

export function registerSetupRoutes(app: Express, db: DatabaseSync, options: { foodsStatus: () => Promise<unknown> }) {
  const setup = async (em: EntityManager) => ({
    needed: (await getSetting<boolean>(em, 'setup_done')) !== true,
    uses: (await getSetting<Uses>(em, 'uses')) ?? null,
    foods: await options.foodsStatus(), // as /api/foods/status
  })

  app.get('/api/setup', async (_req, res) => {
    res.json(await setup(requestEm()))
  })

  // { done: true } once the wizard is finished or skipped; { uses } when picked. Either may be left out.
  app.put('/api/setup', async (req, res) => {
    const { done, uses } = req.body ?? {}
    if (done !== undefined && done !== true) return res.status(400).json({ error: 'done can only be true.' })
    if (uses !== undefined && !isUses(uses)) return res.status(400).json({ error: 'uses is { training, nutrition }, each true or false.' })
    const em = requestEm()
    if (uses) await setSetting(em, 'uses', { training: uses.training, nutrition: uses.nutrition })
    if (done) await setSetting(em, 'setup_done', true)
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
      res.json(await addStarter(requestEm(), db, { template, library, exercises, groups } as StarterRequest))
    } catch (error) {
      if (error instanceof PlanNotEmpty) return res.status(409).json({ error: error.message })
      throw error
    }
  })
}
