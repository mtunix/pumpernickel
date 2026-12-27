// The alcohol of copies made before it was kept with them: without it a copied wine or beer has more kcal than its
// macros give, and warned so (kcalMismatch). Every start (main.ts) looks up those that lack it.
import type { EntityManager } from '@mikro-orm/core'
import { kcalMismatch, nutrientsOf } from '../../shared/food-data/item.ts'
import type { Orm } from '../platform/orm.ts'
import { plainRows } from '../platform/orm-types.ts'
import { userEm } from '../platform/owner.ts'
import { activeUsers } from '../platform/users.ts'
import { Food } from './entities.ts'
import { updateRecipesWith } from './recipe-nutrients.ts'

/** A reference food's alcohol in g per 100; null: not known, or no such food any more. */
export type AlcoholOf = (refId: string) => number | null

/** Fills it in for every person (not disabled). One person's that fails is logged, and stops neither the others nor the start. */
export async function fillAlcohol(orm: Orm, alcoholOf: AlcoholOf) {
  for (const user of await activeUsers(orm.em.fork())) {
    try {
      await userEm(orm, user.id).transactional((em) => fillCopies(em, alcoholOf))
    } catch (error) {
      console.error(`filling in the alcohol of copied foods failed for ${user.username}:`, error)
    }
  }
}

/**
 * The copies that lack it, and the recipes they are in. A copy's own values, which may be corrected, stay; one whose
 * kcal fit only without it was corrected for the missing alcohol, and stays without.
 */
async function fillCopies(em: EntityManager, alcoholOf: AlcoholOf) {
  for (const { id, refId, ...row } of await plainRows(em, Food, { kind: 'copy', alcohol: null })) {
    const alcohol = refId ? alcoholOf(refId) : null
    if (alcohol === null) continue
    const nutrients = nutrientsOf(row)
    if (kcalMismatch(nutrients, alcohol) && !kcalMismatch(nutrients, null)) continue
    await em.nativeUpdate(Food, { id }, { alcohol })
    if (alcohol > 0) await updateRecipesWith(em, id)
  }
}
