// The four meals of a day: stored by a fixed key, shown with a name you can change (GET/PUT /api/meals, in
// meals.routes.ts). A name not changed is the default in the request's language (shared/i18n/); a changed one is
// stored as typed and never translated. Through the ORM (orm.ts).
import type { EntityManager } from '@mikro-orm/core'
import { t } from '../../shared/i18n/index.ts'
import { plainRows } from '../platform/orm-types.ts'
import { MealName } from './entities.ts'

export const mealKeys = ['breakfast', 'lunch', 'dinner', 'snacks'] as const
export type MealKey = (typeof mealKeys)[number]

/** The default names in the language now: Breakfast, Lunch, Dinner, Snacks. */
const defaultNames = (): Record<MealKey, string> => t().diary.meals

export const isMeal = (value: unknown): value is MealKey => mealKeys.includes(value as MealKey)

/** The meals in order of the day, each with its name. */
export async function meals(em: EntityManager) {
  const names = new Map((await plainRows(em, MealName, {})).map((row) => [row.meal, row.name]))
  const defaults = defaultNames()
  return mealKeys.map((key) => ({ key, name: names.get(key) ?? defaults[key] }))
}

/** Names meals, all of changes or none; an empty name (or the default) goes back to the default. */
export async function renameMeals(em: EntityManager, changes: { key: MealKey; name: string }[]) {
  const defaults = defaultNames()
  await em.transactional(async (em) => {
    for (const { key, name } of changes) {
      const trimmed = name.trim()
      if (trimmed && trimmed !== defaults[key]) await em.upsert(MealName, { meal: key, name: trimmed })
      else await em.nativeDelete(MealName, { meal: key })
    }
  })
}
