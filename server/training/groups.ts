// The muscle groups: their names; which exercises train them is in exercises.ts. The table is in entities.ts, the routes
// (/api/groups) in plan.routes.ts. Through the ORM, as log.ts says.
import type { EntityManager } from '@mikro-orm/core'
import { rowId } from '../platform/orm-types.ts'
import { MuscleGroup } from './entities.ts'

/** Every muscle group, by id. */
export async function groupsOf(em: EntityManager) {
  return (await em.find(MuscleGroup, {}, { orderBy: { id: 'asc' } })).map(({ id, name }) => ({ id, name }))
}

/** Adds a muscle group; returns its id. */
export async function addGroup(em: EntityManager, name: string) {
  return Number(await em.insert(MuscleGroup, { name }))
}

/** Renames a muscle group; an id no group has changes nothing. */
export async function renameGroup(em: EntityManager, id: unknown, name: string) {
  const row = rowId(id)
  if (row !== undefined) await em.nativeUpdate(MuscleGroup, { id: row }, { name })
}

/** Deletes a muscle group, and takes it off every exercise; an id no group has deletes nothing. */
export async function deleteGroup(em: EntityManager, id: unknown) {
  const row = rowId(id)
  if (row !== undefined) await em.nativeDelete(MuscleGroup, { id: row })
}
