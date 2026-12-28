// What every start does on a training.db whose tables are up to date (db.ts opens it), and what a new person needs.
import type { EntityManager } from '@mikro-orm/core'
import type { Orm } from './platform/orm.ts'
import { userEmIn } from './platform/owner.ts'
import { getInstanceSetting, setInstanceSetting } from './settings/settings.ts'
import { markInstanceSetupDone, markSetupDoneIfUsed } from './setup/setup.ts'
import { ensurePlan } from './training/plan.ts'
import { User } from './platform/users.ts'

/**
 * What every start does once the tables are up to date, all or nothing: for every person, what they need to start
 * (startUser); and once for the instance (setup_checked), the setup wizard skipped for each person whose data was in
 * use before it existed; then the instance's steps of the wizard counted as done when an admin finished it
 * (instance_setup_done). (Also for tests that copy a migrated database.)
 */
export async function startDatabase(orm: Orm) {
  await orm.em.fork().transactional(async (em) => {
    // Everyone, also the disabled: their data stays as it must be until it is deleted.
    const users = await em.find(User, {}, { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    for (const user of users) await startUser(userEmIn(em, user.id))
    // A marker of its own, not "the table is new": other settings (e.g. the food country) may have been stored
    // before this ran.
    if ((await getInstanceSetting(em, 'setup_checked')) === undefined) {
      for (const user of users) await markSetupDoneIfUsed(userEmIn(em, user.id))
      await setInstanceSetting(em, 'setup_checked', true)
    }
    // Until known: whether an admin finished the wizard before its instance's steps were told apart (setup/setup.ts).
    await markInstanceSetupDone(
      em,
      users.filter((user) => user.role === 'admin').map((user) => userEmIn(em, user.id)),
    )
    // Once: the oldest account, the one the migration to accounts gave every row there was, owns what a device kept
    // from before there were accounts (Me.first, client/offline/person-data.ts). Kept by id, so that if that account
    // is ever removed nobody else becomes its owner.
    if ((await getInstanceSetting(em, 'device_data_owner')) === undefined && users[0]) await setInstanceSetting(em, 'device_data_owner', users[0].id)
  })
}

/** What a person needs to start, made at every start (and for a new person): their first plan. em is theirs. */
export async function startUser(em: EntityManager) {
  await ensurePlan(em)
}
