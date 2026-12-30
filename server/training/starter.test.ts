// The starter data itself: every reference resolves, and nothing a template asks for is impossible.
import { compendiumActivity } from '../activities/activities.ts'
import { withLocale } from '../settings/request-locale.ts'
import { setRange } from '../../shared/training/rules.ts'
import { isLibraryExercise } from './starter.ts'
import { equipment, type Equipment } from '../../shared/training/starter/equipment.ts'
import { groupsOf, type Pattern, patterns, starterExercises } from '../../shared/training/starter/exercises.ts'
import { starterGroups } from '../../shared/training/starter/groups.ts'
import { localStarter } from '../../shared/training/starter/localized.ts'
import { equipmentOf, starterTemplates, templateIds } from '../../shared/training/starter/templates.ts'
import { skillOf, skillOfGoal } from '../../shared/training/skills/graph.ts'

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
  'front-squat',
  'band-squat',
  'pistol-squat',
  'box-pistol',
  'sissy-squat',
  'wall-sit',
  'forward-lunge',
  'barbell-lunge',
  'band-split-squat',
  'lateral-lunge',
  'dumbbell-step-up',
  'sumo-deadlift',
  'dumbbell-romanian-deadlift',
  'single-leg-romanian-deadlift',
  'band-romanian-deadlift',
  'good-morning',
  'kettlebell-swing',
  'single-leg-glute-bridge',
  'back-extension',
  'superman',
  'nordic-curl',
  'negative-nordic-curl',
  'sliding-leg-curl',
  'single-leg-sliding-leg-curl',
  'band-leg-curl',
  'dumbbell-leg-curl',
  'seated-calf-raise',
  'leg-press-calf-raise',
  'dumbbell-calf-raise',
  'bodyweight-calf-raise',
  'bent-knee-calf-raise',
  'band-calf-press',
  'incline-bench-press',
  'close-grip-bench-press',
  'machine-chest-press',
  'dumbbell-floor-press',
  'dumbbell-fly',
  'cable-fly',
  'machine-fly',
  'incline-push-up',
  'knee-push-up',
  'decline-push-up',
  'narrow-push-up',
  'archer-push-up',
  'one-arm-push-up',
  'band-push-up',
  'ring-dip',
  'negative-dip',
  'bench-dip',
  'arnold-press',
  'machine-shoulder-press',
  'band-overhead-press',
  'elevated-pike-push-up',
  'negative-handstand-push-up',
  'handstand-push-up',
  'wall-walk',
  'chest-to-wall-handstand',
  'dumbbell-front-raise',
  'cable-lateral-raise',
  'band-lateral-raise',
  'rear-delt-fly',
  'machine-reverse-fly',
  'band-pull-apart',
  'prone-y-raise',
  'skull-crusher',
  'triceps-kickback',
  'band-triceps-pushdown',
  'bodyweight-triceps-extension',
  'dumbbell-bent-over-row',
  'chest-supported-row',
  't-bar-row',
  'machine-row',
  'band-row',
  'inverted-row',
  'table-row',
  'ring-row',
  'negative-pull-up',
  'band-assisted-pull-up',
  'neutral-grip-pull-up',
  'weighted-pull-up',
  'archer-pull-up',
  'scapular-pull-up',
  'tuck-front-lever',
  'advanced-tuck-front-lever',
  'one-leg-front-lever',
  'straddle-front-lever',
  'front-lever',
  'lock-off-hold',
  'straight-arm-pulldown',
  'band-lat-pulldown',
  'dumbbell-pullover',
  'sliding-floor-pulldown',
  'barbell-curl',
  'cable-curl',
  'incline-dumbbell-curl',
  'preacher-curl',
  'band-curl',
  'reverse-curl',
  'cable-external-rotation',
  'side-lying-external-rotation',
  'band-external-rotation-90',
  'band-internal-rotation',
  'cuban-press',
  'scaption-raise',
  'prone-w-raise',
  'hollow-hold',
  'bird-dog',
  'ab-wheel-rollout',
  'plank-pull-through',
  'band-pallof-press',
  'cable-pallof-press',
  'turkish-get-up',
  'crunch',
  'reverse-crunch',
  'sit-up',
  'weighted-sit-up',
  'cable-crunch',
  'lying-leg-raise',
  'hanging-leg-raise',
  'tuck-l-sit',
  'l-sit',
  'side-plank-hip-dip',
  'copenhagen-plank',
  'russian-twist',
  'suitcase-carry',
  'dumbbell-side-bend',
  'cable-wood-chop',
  'band-wood-chop',
  'light-hang',
  'hangboard-repeater',
  'pinch-block-lift',
  'plate-pinch',
  'wrist-curl',
  'wrist-pronation-supination',
  'wrist-push-up',
  'finger-extension',
  'hack-squat',
  'dumbbell-lunge',
  'trap-bar-deadlift',
  'hip-abduction-machine',
  'band-face-pull',
  'barbell-upright-row',
  'dumbbell-shrug',
  'cable-overhead-triceps-extension',
  'concentration-curl',
  'cable-internal-rotation',
  'mountain-climber',
  'assisted-pistol-squat',
  'beginner-shrimp-squat',
  'intermediate-shrimp-squat',
  'shrimp-squat',
  'assisted-dragon-squat',
  'elevated-dragon-squat',
  'dragon-squat',
  'straight-bridge',
  'incline-bridge',
  'bridge',
  'wall-walk-bridge',
  'stand-to-stand-bridge',
  'wall-push-up',
  'incline-one-arm-push-up',
  'ring-push-up',
  'rto-push-up',
  'pseudo-planche-push-up',
  'straight-bar-dip',
  'support-hold',
  'ring-support-hold',
  'rto-support-hold',
  'deep-handstand-push-up',
  'freestanding-handstand-push-up',
  'handstand-kick-up',
  'handstand-toe-pull',
  'freestanding-handstand',
  'planche-lean',
  'frog-stand',
  'tuck-planche',
  'advanced-tuck-planche',
  'straddle-planche',
  'planche',
  'elevated-row',
  'archer-row',
  'one-arm-row',
  'chest-to-bar-pull-up',
  'false-grip-pull-up',
  'assisted-one-arm-pull-up',
  'negative-one-arm-pull-up',
  'one-arm-pull-up',
  'negative-muscle-up',
  'bar-muscle-up',
  'ring-muscle-up',
  'german-hang',
  'skin-the-cat',
  'tuck-back-lever',
  'advanced-tuck-back-lever',
  'straddle-back-lever',
  'back-lever',
  'standing-ab-wheel-rollout',
  'toes-to-bar',
  'foot-supported-l-sit',
  'one-leg-l-sit',
  'straddle-l-sit',
  'v-sit',
  'tuck-dragon-flag',
  'one-leg-dragon-flag',
  'negative-dragon-flag',
  'dragon-flag',
  'vertical-flag',
  'tuck-flag',
  'one-leg-flag',
  'straddle-flag',
  'human-flag',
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

/** The first 46 exercises, with the names an app still open on a version from before the ids sends for them. */
const namedBefore = [
  ['back-squat', 'Back squat', 'Kniebeuge'],
  ['goblet-squat', 'Goblet squat', 'Goblet Squat'],
  ['leg-press', 'Leg press', 'Beinpresse'],
  ['bulgarian-split-squat', 'Bulgarian split squat', 'Bulgarische Kniebeuge'],
  ['dumbbell-walking-lunge', 'Walking lunge', 'Ausfallschritte im Gehen'],
  ['leg-extension', 'Leg extension', 'Beinstrecken'],
  ['deadlift', 'Deadlift', 'Kreuzheben'],
  ['romanian-deadlift', 'Romanian deadlift', 'Rumänisches Kreuzheben'],
  ['leg-curl', 'Leg curl', 'Beinbeugen'],
  ['hip-thrust', 'Hip thrust', 'Hip Thrust'],
  ['standing-calf-raise', 'Standing calf raise', 'Wadenheben stehend'],
  ['bodyweight-squat', 'Bodyweight squat', 'Kniebeuge ohne Gewicht'],
  ['reverse-lunge', 'Reverse lunge', 'Ausfallschritte rückwärts'],
  ['split-squat', 'Split squat', 'Split Squat'],
  ['glute-bridge', 'Glute bridge', 'Beckenheben'],
  ['single-leg-calf-raise', 'Single-leg calf raise', 'Wadenheben einbeinig'],
  ['bench-press', 'Bench press', 'Bankdrücken'],
  ['dumbbell-bench-press', 'Dumbbell bench press', 'Kurzhantel-Bankdrücken'],
  ['incline-dumbbell-press', 'Incline dumbbell press', 'Schrägbankdrücken mit Kurzhanteln'],
  ['overhead-press', 'Overhead press', 'Überkopfdrücken'],
  ['dumbbell-shoulder-press', 'Dumbbell shoulder press', 'Kurzhantel-Schulterdrücken'],
  ['lateral-raise', 'Lateral raise', 'Seitheben'],
  ['triceps-pushdown', 'Triceps pushdown', 'Trizepsdrücken am Kabel'],
  ['overhead-triceps-extension', 'Overhead triceps extension', 'Trizepsstrecken über Kopf'],
  ['dip', 'Dip', 'Dips'],
  ['push-up', 'Push-up', 'Liegestütz'],
  ['pike-push-up', 'Pike push-up', 'Pike-Push-up'],
  ['barbell-row', 'Barbell row', 'Langhantelrudern'],
  ['one-arm-dumbbell-row', 'One-arm dumbbell row', 'Einarmiges Kurzhantelrudern'],
  ['lat-pulldown', 'Lat pulldown', 'Latzug'],
  ['seated-cable-row', 'Seated cable row', 'Rudern am Kabel'],
  ['face-pull', 'Face pull', 'Face Pull'],
  ['biceps-curl', 'Biceps curl', 'Bizepscurl'],
  ['hammer-curl', 'Hammer curl', 'Hammercurl'],
  ['pull-up', 'Pull-up', 'Klimmzug'],
  ['chin-up', 'Chin-up', 'Klimmzug im Untergriff'],
  ['band-external-rotation', 'Band external rotation', 'Außenrotation mit Band'],
  ['plank', 'Plank', 'Unterarmstütz'],
  ['side-plank', 'Side plank', 'Seitstütz'],
  ['dead-bug', 'Dead bug', 'Dead Bug'],
  ['hanging-knee-raise', 'Hanging knee raise', 'Knieheben im Hang'],
  ['dead-hang', 'Dead hang', 'Hängen'],
  ['max-hang', 'Max hangs', 'Max Hangs'],
  ['farmers-carry', "Farmer's carry", "Farmer's Walk"],
  ['reverse-wrist-curl', 'Reverse wrist curl', 'Handgelenkcurl im Obergriff'],
  ['bouldering', 'Bouldering', 'Bouldern'],
]

test('the first 46 exercises are still known by those names', () => {
  for (const [id, english, german] of namedBefore)
    for (const [locale, name] of [
      ['en-GB', english],
      ['de-DE', german],
    ] as const)
      withLocale(locale, () => {
        expect(isLibraryExercise(name), name).toBe(true)
        expect(localStarter().exercises.find((exercise) => exercise.name === name)?.id).toBe(id)
      })
})

test('the common exercises, which the setup offers to add, are the first 46', () => {
  const common = starterExercises.filter((exercise) => exercise.common).map((exercise) => exercise.id)
  expect(common.toSorted()).toEqual(Object.keys(linkedBefore).toSorted())
})

test('what a plan notes as per leg or per side is counted per side', () => {
  const noted = starterTemplates.flatMap((t) => t.days.flatMap((day) => day.entries)).filter((entry) => /^Per (leg|side)$/.test(entry.notes ?? ''))
  expect(noted.length).toBeGreaterThan(0)
  const sided = starterExercises.filter((exercise) => exercise.perSide).map((exercise): string => exercise.name)
  for (const entry of noted) expect(sided).toContain(entry.exercise)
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

const byName = new Map(starterExercises.map((exercise) => [exercise.name, exercise]))
const templateOf = (id: string) => starterTemplates.find((template) => template.id === id)!
const entriesOf = (id: string) => templateOf(id).days.flatMap((day) => day.entries.map((entry) => ({ weekday: day.weekday, ...entry })))

test.each(starterTemplates.filter(({ days }) => days.length))('$name trains each large muscle group every week, not only as a help or an option', ({ id }) => {
  const trained = new Set(entriesOf(id).flatMap(({ exercise, optional }) => (optional ? [] : byName.get(exercise)!.primary)))
  const large = ['Chest', 'Shoulders', 'Back & lats', 'Quads', 'Glutes', 'Hamstrings', 'Core']
  const climbed = entriesOf(id).some(({ exercise }) => exercise === 'Bouldering') ? ['Back & lats'] : [] // (climbing pulls enough)
  expect(large.filter((group) => !trained.has(group as never) && !climbed.includes(group))).toEqual([])
})

test('what each plan needs: nothing of a gym at home or for climbers', () => {
  const needed = (id: string) => [...equipmentOf(templateOf(id))]
  expect(needed('full-body')).toEqual(['barbell', 'dumbbells', 'cable', 'machine', 'bench'])
  expect(needed('bodyweight')).toEqual(['pull-up-bar'])
  expect(needed('calisthenics-basics')).toEqual(['pull-up-bar'])
  expect(needed('calisthenics')).toEqual(['pull-up-bar', 'dip-bars'])
  expect(needed('climber')).toEqual(['dumbbells', 'pull-up-bar', 'bands', 'hangboard', 'climbing-wall'])
  expect(needed('climber-6-day')).toEqual(['barbell', 'dumbbells', 'added-weight', 'pull-up-bar', 'dip-bars', 'bands', 'hangboard', 'climbing-wall'])
  expect(needed('own')).toEqual([])
})

test('the calisthenics plan has the first step of the front lever and of the handstand push-up, twice a week, below its target', () => {
  for (const id of ['front-lever', 'handstand-push-up']) {
    const [first] = skillOf(id)!.steps
    const planned = entriesOf('calisthenics').filter(({ exercise }) => byName.get(exercise)!.id === first.exercise)
    expect(planned.map(({ sets, reps }) => [sets, Number(reps.match(/–(\d+)/)![1])])).toEqual([
      [String(first.target.sets), first.target.amount],
      [String(first.target.sets), first.target.amount],
    ])
  }
})

test('the calisthenics basics start on the way to the pull-up and the push-up, on every day, below the target, and ask for neither', () => {
  const byDay = (name: string) => entriesOf('calisthenics-basics').filter(({ exercise }) => exercise === name)
  expect(byDay('Dead hang').map(({ weekday, sets, reps }) => [weekday, sets, reps])).toEqual([1, 3, 5].map((day) => [day, '3', '18–30 s']))
  expect(byDay('Incline push-up').map(({ weekday, sets, reps }) => [weekday, sets, reps])).toEqual([1, 3, 5].map((day) => [day, '3', '5–8']))
  // Nothing in it is a goal, or hard on the joints: who starts from zero can do each of them.
  const planned = entriesOf('calisthenics-basics').map(({ exercise }) => byName.get(exercise)!)
  expect(planned.filter(({ id, demanding }) => demanding || skillOfGoal(id)).map(({ id }) => id)).toEqual([])
})

test('the climber’s six days: Saturday off, max hangs first and rested from climbing', () => {
  expect(templateOf('climber-6-day').days.map(({ weekday }) => weekday)).toEqual([1, 2, 3, 4, 5, 7])
  expect(templateOf('climber-6-day').days.find(({ weekday }) => weekday === 5)!.entries[0].exercise).toBe('Max hangs')
})

test('every bouldering session of a plan is 120 minutes', () => {
  const climbed = (id: string) => entriesOf(id).filter(({ exercise }) => exercise === 'Bouldering')
  expect(climbed('climber').map(({ weekday, reps, minutes }) => [weekday, reps, minutes])).toEqual([
    [1, '120 min', 120],
    [5, '120 min', 120],
  ])
  expect(climbed('climber-6-day').map(({ weekday, reps, minutes }) => [weekday, reps, minutes])).toEqual([
    [2, '120 min', 120],
    [4, '120 min', 120],
    [7, '120 min', 120],
  ])
})

test('held exercises are planned in seconds, the others in reps or minutes', () => {
  for (const template of starterTemplates)
    for (const entry of template.days.flatMap((day) => day.entries)) {
      const exercise = starterExercises.find((e) => e.name === entry.exercise)!
      if (exercise.measure === 'seconds') expect(entry.reps, entry.exercise).toMatch(/\d+ s\b/)
      else expect(entry.reps, entry.exercise).not.toMatch(/\d+ s\b/)
    }
})

test('every group is the main one of at least 8 exercises', () => {
  const few = starterGroups.filter((group) => starterExercises.filter(({ primary }) => primary.includes(group)).length < 8)
  expect(few).toEqual([])
})

/** What people train with, by what they have: an exercise counts for a kit when it needs only that, and the first of it. */
const kits: Record<string, (needs: Equipment[]) => boolean> = {
  nothing: (needs) => needs.length === 0,
  'a pull-up bar and bands': (needs) => needs.length > 0 && needs.every((item) => ['pull-up-bar', 'bands'].includes(item)),
  dumbbells: (needs) => needs.includes('dumbbells') && needs.every((item) => ['dumbbells', 'bench'].includes(item)),
  'a gym': (needs) =>
    needs.some((item) => ['barbell', 'cable', 'machine'].includes(item)) && needs.every((item) => ['barbell', 'cable', 'machine', 'bench'].includes(item)),
}

/** The kits a pattern has no exercise for in the library; every other pattern has one for each. */
const without: Partial<Record<Pattern, string[]>> = {
  'hip-abduction': ['nothing', 'a pull-up bar and bands', 'dumbbells'], // (one exercise so far)
  'shoulder-raise': ['nothing'], // raising the arms takes a weight
  grip: ['nothing'], // so does holding on
  wrist: ['a pull-up bar and bands', 'a gym'],
  climbing: Object.keys(kits),
}

test.each(patterns)('%s: there is an exercise for every kit that can have one', (pattern) => {
  const needs = starterExercises.filter((exercise) => exercise.pattern === pattern).map((exercise) => exercise.needs)
  expect(Object.keys(kits).filter((kit) => !needs.some(kits[kit]))).toEqual(without[pattern] ?? [])
})

test('bands are asked for only where they are needed, and help only where they are asked for', () => {
  const [withBands, helped] = [starterExercises.filter(({ track }) => track === 'bands'), starterExercises.filter(({ assisted }) => assisted)]
  expect(withBands.length).toBeGreaterThan(0)
  for (const { id, needs } of withBands) expect(needs, id).toContain('bands')
  expect(helped.map(({ id }) => id)).toEqual(['band-assisted-pull-up'])
  for (const { id, track } of helped) expect(track, id).toBe('bands')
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
