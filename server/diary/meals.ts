// The four meals of a day: stored by a fixed key, shown with a name you can change (GET/PUT /api/meals).
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'

export const mealSchema = `
  -- Display names of the meals, when changed from the default. Entries store the key, so renaming changes no day.
  CREATE TABLE IF NOT EXISTS meal_names (
    meal TEXT PRIMARY KEY, -- breakfast | lunch | dinner | snacks
    name TEXT NOT NULL CHECK (name <> '')
  );
`

export const mealKeys = ['breakfast', 'lunch', 'dinner', 'snacks'] as const
export type MealKey = (typeof mealKeys)[number]

const defaultNames: Record<MealKey, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' }

export const isMeal = (value: unknown): value is MealKey => mealKeys.includes(value as MealKey)

/** The meals in order of the day, each with its name. */
export function meals(db: DatabaseSync) {
  const names = new Map(db.prepare('SELECT meal, name FROM meal_names').all().map((row) => [row.meal, String(row.name)]))
  return mealKeys.map((key) => ({ key, name: names.get(key) ?? defaultNames[key] }))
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
    for (const { key, name } of changes) {
      const trimmed = name.trim()
      if (trimmed && trimmed !== defaultNames[key as MealKey])
        db.prepare('INSERT INTO meal_names (meal, name) VALUES (?, ?) ON CONFLICT (meal) DO UPDATE SET name = excluded.name').run(key, trimmed)
      else db.prepare('DELETE FROM meal_names WHERE meal = ?').run(key)
    }
    res.json(meals(db))
  })
}
