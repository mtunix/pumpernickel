// The four meals of a day: stored by a fixed key, shown with a name you can change (GET/PUT /api/meals). A name not
// changed is the default in the request's language (i18n/); a changed one is stored as typed and never translated.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { t } from '../i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'

/** Display names of the meals, when changed from the default. Entries store the key, so renaming changes no day. */
export const MealName = defineEntity({
  name: 'MealName',
  tableName: 'meal_names',
  properties: {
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
export function meals(db: DatabaseSync) {
  const names = new Map(db.prepare('SELECT meal, name FROM meal_names').all().map((row) => [row.meal, String(row.name)]))
  const defaults = defaultNames()
  return mealKeys.map((key) => ({ key, name: names.get(key) ?? defaults[key] }))
}

export function registerMealRoutes(app: Express, db: DatabaseSync) {
  app.get('/api/meals', (_req, res) => {
    res.json(meals(db))
  })

  // Body: [{ key, name }]; an empty name goes back to the default.
  app.put('/api/meals', (req, res) => {
    const changes = Array.isArray(req.body) ? req.body : []
    if (changes.some((meal) => !isMeal(meal?.key) || typeof meal.name !== 'string'))
      return res.status(400).json({ error: 'Send [{ key, name }] with key breakfast, lunch, dinner or snacks.' })
    const defaults = defaultNames()
    for (const { key, name } of changes) {
      const trimmed = name.trim()
      if (trimmed && trimmed !== defaults[key as MealKey])
        db.prepare('INSERT INTO meal_names (meal, name) VALUES (?, ?) ON CONFLICT (meal) DO UPDATE SET name = excluded.name').run(key, trimmed)
      else db.prepare('DELETE FROM meal_names WHERE meal = ?').run(key)
    }
    res.json(meals(db))
  })
}
