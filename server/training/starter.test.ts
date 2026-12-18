// The starter data itself: every reference resolves, and nothing a template asks for is impossible.
import { compendiumActivity } from '../activities/activities.ts'
import { setRange } from '../../shared/training/rules.ts'
import { starterExercises } from '../../shared/training/starter/exercises.ts'
import { starterGroups } from '../../shared/training/starter/groups.ts'
import { starterTemplates, templateIds } from '../../shared/training/starter/templates.ts'

const names = starterExercises.map((exercise) => exercise.name)

test('every activity code is in the 2024 Compendium', () => {
  for (const exercise of starterExercises) expect(compendiumActivity(exercise.activityCode), exercise.name).toBeDefined()
})

test('exercise and group names are unique, and every exercise trains a standard group', () => {
  expect(new Set(names).size).toBe(names.length)
  expect(new Set(starterGroups).size).toBe(12)
  for (const exercise of starterExercises) {
    expect(exercise.groups.length, exercise.name).toBeGreaterThan(0)
    for (const group of exercise.groups) expect(starterGroups, exercise.name).toContain(group)
  }
})

test('every template entry is a library exercise, once a day, on a weekday', () => {
  expect(starterTemplates.map((t) => t.id)).toEqual([...templateIds])
  for (const template of starterTemplates)
    for (const day of template.days) {
      expect(day.weekday).toBeGreaterThanOrEqual(1)
      expect(day.weekday).toBeLessThanOrEqual(7)
      const exercises = day.entries.map((entry) => entry.exercise)
      expect(new Set(exercises).size, `${template.id} ${day.name}`).toBe(exercises.length)
      for (const entry of day.entries) {
        expect(names, `${template.id} ${day.name}`).toContain(entry.exercise)
        expect(setRange(entry.sets).min, entry.exercise).toBeGreaterThan(0)
      }
    }
})

test('held exercises are planned in seconds, the others in reps or minutes', () => {
  for (const template of starterTemplates)
    for (const entry of template.days.flatMap((day) => day.entries)) {
      const exercise = starterExercises.find((e) => e.name === entry.exercise)!
      if (exercise.measure === 'seconds') expect(entry.reps, entry.exercise).toMatch(/\d+ s\b/)
      else expect(entry.reps, entry.exercise).not.toMatch(/\d+ s\b/)
    }
})

test('easier variations only on exercises that note reps', () => {
  for (const exercise of starterExercises.filter((e) => e.easier)) expect(exercise.track, exercise.name).not.toBe('sets')
})

test('only Build my own has no days; the days of a template are in weekday order', () => {
  for (const template of starterTemplates) {
    expect(template.days.length === 0, template.id).toBe(template.id === 'own')
    const weekdays = template.days.map((day) => day.weekday)
    expect(weekdays, template.id).toEqual([...weekdays].sort())
    expect(new Set(weekdays).size, template.id).toBe(weekdays.length)
  }
})
