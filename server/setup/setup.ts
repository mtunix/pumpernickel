// The first run: whether the welcome wizard is still to come (setup_done, a setting of the person's), what the app is
// used for, and adding starter content (training/starter.ts). The routes (GET/PUT /api/setup, POST /api/setup/starter)
// are in setup.routes.ts.
// The wizard has a person's steps (everyone's, once: their language, units, profile, plan) and the instance's (the
// food data: its import is one for everyone). The instance's are an admin's, once for the instance: instanceSteps is
// true only for an admin, until an admin has finished the wizard (instance_setup_done, an instance setting).
import type { EntityManager } from '@mikro-orm/core'
import { Profile, Weight } from '../body/index.ts'
import { DiaryEntry } from '../diary/index.ts'
import { userOf } from '../platform/owner.ts'
import { getInstanceSetting, getSetting, setInstanceSetting, setSetting } from '../settings/index.ts'
import { Exercise, SetLog } from '../training/index.ts'
import { User } from '../platform/users.ts'

/** What the app is used for, as picked in the wizard; it decides which steps follow and which tab opens first. */
export type Uses = { training: boolean; nutrition: boolean }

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
export const isAdmin = async (em: EntityManager) => (await em.findOne(User, { id: userOf(em) }, { fields: ['role'] }))?.role === 'admin'

/** Whether the wizard shows em's person the instance's steps: an admin, while no admin has finished it. */
export async function instanceSteps(em: EntityManager) {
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
