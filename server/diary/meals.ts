// The four meals of a day: stored by a fixed key, shown with a name you can change (GET/PUT /api/meals). A name not
// changed is the default in the request's language (shared/i18n/); a changed one is stored as typed and never
// translated. Through the ORM (orm.ts).
import type { Express } from 'express'
import type { EntityManager } from '@mikro-orm/core'
import { t } from '../../shared/i18n/index.ts'
import { plainRows } from '../platform/orm-types.ts'
import { requestEm } from '../platform/request-em.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { owner } from '../platform/owner.ts'

/** Display names of the meals, when changed from the default. Entries store the key, so renaming changes no day. */
export const MealName = defineEntity({
  name: 'MealName',
  tableName: 'meal_names',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    meal: p.text().primary(), // breakfast | lunch | dinner | snacks
    name: p.text(),
  },
  checks: [{ name: 'meal_names_name_check', expression: "name <> ''" }],
})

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

export function registerMealRoutes(app: Express) {
  app.get('/api/meals', async (_req, res) => {
    res.json(await meals(requestEm()))
  })

  // Body: [{ key, name }]; an empty name goes back to the default.
  app.put('/api/meals', async (req, res) => {
    const changes = Array.isArray(req.body) ? req.body : []
    if (changes.some((meal) => !isMeal(meal?.key) || typeof meal.name !== 'string'))
      return res.status(400).json({ error: 'Send [{ key, name }] with key breakfast, lunch, dinner or snacks.' })
    const em = requestEm()
    const defaults = defaultNames()
    for (const { key, name } of changes) {
      const trimmed = name.trim()
      if (trimmed && trimmed !== defaults[key as MealKey]) await em.upsert(MealName, { meal: key, name: trimmed })
      else await em.nativeDelete(MealName, { meal: key })
    }
    res.json(await meals(em))
  })
}
