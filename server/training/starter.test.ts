// The starter data itself: every reference resolves, and nothing a template asks for is impossible.
import { compendiumActivity } from '../activities/activities.ts'
import { withLocale } from '../settings/request-locale.ts'
import { setRange } from '../../shared/training/rules.ts'
import { equipment } from '../../shared/training/starter/equipment.ts'
import { groupsOf, patterns, starterExercises } from '../../shared/training/starter/exercises.ts'
import { starterGroups } from '../../shared/training/starter/groups.ts'
import { localStarter } from '../../shared/training/starter/localized.ts'
import { starterTemplates, templateIds } from '../../shared/training/starter/templates.ts'

const names = starterExercises.map((exercise) => exercise.name)

test('every activity code is in the 2024 Compendium', () => {
  for (const exercise of starterExercises) expect(compendiumActivity(exercise.activityCode), exercise.name).toBeDefined()
})

test('exercise and group names are unique, and every exercise trains a standard group', () => {
  expect(new Set(names).size).toBe(names.length)
  expect(new Set(starterGroups).size).toBe(12)
  for (const exercise of starterExercises) {
    expect(exercise.primary.length, exercise.name).toBeGreaterThan(0)
    expect(new Set(groupsOf(exercise)).size, exercise.name).toBe(groupsOf(exercise).length) // each group once
    for (const group of groupsOf(exercise)) expect(starterGroups, exercise.name).toContain(group)
  }
})

test('every exercise needs known equipment, each once, and has a known pattern', () => {
  for (const { id, needs, pattern } of starterExercises) {
    expect(new Set(needs).size, id).toBe(needs.length)
    for (const item of needs) expect(equipment, id).toContain(item)
    expect(patterns, id).toContain(pattern)
  }
})

/**
 * Every id there is, and with it every id ever released: people's exercises point to them. Add new ones; never change
 * or remove one.
 */
const releasedIds = [
  'back-squat',
  'goblet-squat',
  'leg-press',
  'bulgarian-split-squat',
  'dumbbell-walking-lunge',
  'leg-extension',
  'deadlift',
  'romanian-deadlift',
  'leg-curl',
  'hip-thrust',
  'standing-calf-raise',
  'bodyweight-squat',
  'reverse-lunge',
  'split-squat',
  'glute-bridge',
  'single-leg-calf-raise',
  'bench-press',
  'dumbbell-bench-press',
  'incline-dumbbell-press',
  'overhead-press',
  'dumbbell-shoulder-press',
  'lateral-raise',
  'triceps-pushdown',
  'overhead-triceps-extension',
  'dip',
  'push-up',
  'pike-push-up',
  'barbell-row',
  'one-arm-dumbbell-row',
  'lat-pulldown',
  'seated-cable-row',
  'face-pull',
  'biceps-curl',
  'hammer-curl',
  'pull-up',
  'chin-up',
  'band-external-rotation',
  'plank',
  'side-plank',
  'dead-bug',
  'hanging-knee-raise',
  'dead-hang',
  'max-hang',
  'farmers-carry',
  'reverse-wrist-curl',
  'bouldering',
]

test('the ids are the ones released, each once, in kebab-case, and none is also a name', () => {
  expect(starterExercises.map((exercise) => exercise.id).toSorted()).toEqual(releasedIds.toSorted())
  for (const id of releasedIds) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  const everyName = [names, withLocale('de-DE', localStarter).exercises.map((exercise) => exercise.name)].flat()
  expect(everyName.filter((name) => releasedIds.includes(name))).toEqual([])
})

/** The groups the first 46 exercises were linked to before they had primary and secondary ones. */
const linkedBefore: Record<string, string[]> = {
  'back-squat': ['Quads', 'Glutes'],
  'goblet-squat': ['Quads', 'Glutes'],
  'leg-press': ['Quads', 'Glutes'],
  'bulgarian-split-squat': ['Quads', 'Glutes'],
  'dumbbell-walking-lunge': ['Quads', 'Glutes'],
  'leg-extension': ['Quads'],
  deadlift: ['Hamstrings', 'Glutes', 'Back & lats'],
  'romanian-deadlift': ['Hamstrings', 'Glutes'],
  'leg-curl': ['Hamstrings'],
  'hip-thrust': ['Glutes', 'Hamstrings'],
  'standing-calf-raise': ['Calves'],
  'bodyweight-squat': ['Quads', 'Glutes'],
  'reverse-lunge': ['Quads', 'Glutes'],
  'split-squat': ['Quads', 'Glutes'],
  'glute-bridge': ['Glutes', 'Hamstrings'],
  'single-leg-calf-raise': ['Calves'],
  'bench-press': ['Chest', 'Triceps', 'Shoulders'],
  'dumbbell-bench-press': ['Chest', 'Triceps', 'Shoulders'],
  'incline-dumbbell-press': ['Chest', 'Shoulders', 'Triceps'],
  'overhead-press': ['Shoulders', 'Triceps'],
  'dumbbell-shoulder-press': ['Shoulders', 'Triceps'],
  'lateral-raise': ['Shoulders'],
  'triceps-pushdown': ['Triceps'],
  'overhead-triceps-extension': ['Triceps'],
  dip: ['Chest', 'Triceps', 'Shoulders'],
  'push-up': ['Chest', 'Triceps', 'Shoulders'],
  'pike-push-up': ['Shoulders', 'Triceps'],
  'barbell-row': ['Back & lats', 'Biceps'],
  'one-arm-dumbbell-row': ['Back & lats', 'Biceps'],
  'lat-pulldown': ['Back & lats', 'Biceps'],
  'seated-cable-row': ['Back & lats', 'Biceps'],
  'face-pull': ['Shoulders', 'Rotator cuff'],
  'biceps-curl': ['Biceps'],
  'hammer-curl': ['Biceps', 'Fingers & forearms'],
  'pull-up': ['Back & lats', 'Biceps'],
  'chin-up': ['Back & lats', 'Biceps'],
  'band-external-rotation': ['Rotator cuff'],
  plank: ['Core'],
  'side-plank': ['Core'],
  'dead-bug': ['Core'],
  'hanging-knee-raise': ['Core'],
  'dead-hang': ['Fingers & forearms'],
  'max-hang': ['Fingers & forearms'],
  'farmers-carry': ['Fingers & forearms', 'Core'],
  'reverse-wrist-curl': ['Fingers & forearms'],
  bouldering: ['Fingers & forearms', 'Back & lats'],
}

test('the first 46 exercises link the groups they always did, so weekly sets stay as they were', () => {
  const linked = Object.fromEntries(starterExercises.filter(({ id }) => id in linkedBefore).map((exercise) => [exercise.id, groupsOf(exercise).toSorted()]))
  expect(linked).toEqual(Object.fromEntries(Object.entries(linkedBefore).map(([id, groups]) => [id, groups.toSorted()])))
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
