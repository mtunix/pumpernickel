import { starterExercises } from './exercises.ts'
import { everyStarter } from './localized.ts'
import { libraryFinds, libraryMatch, librarySuggestions } from './match.ts'

test.each([
  ['Dips', 'dip'],
  ['Military press', 'overhead-press'],
  ['push ups', 'push-up'],
  ['Pullups', 'pull-up'],
  ['Weighted pull-ups', 'weighted-pull-up'],
  ['Pistols', 'pistol-squat'],
  ['Nordic curl negatives', 'negative-nordic-curl'],
  ['Romanian deadlifts, single leg', 'single-leg-romanian-deadlift'],
  ['Side plank hip dips', 'side-plank-hip-dip'],
  ['Farmers carry', 'farmers-carry'],
  ['Cable crunches', 'cable-crunch'],
  ['Wrist pronation / supination', 'wrist-pronation-supination'],
  ['Klimmzüge', 'pull-up'], // German names too, whatever the language shown
  ['kniebeugen', 'back-squat'],
  ['Bizeps-Curl', 'biceps-curl'], // written apart or together, with a word that ends in s inside
  ['Bizeps Curls', 'biceps-curl'],
  ['Bicepscurl', 'biceps-curl'],
  ['Trizeps-Drücken', 'triceps-pushdown'],
  ['Trizeps Drücken', 'triceps-pushdown'],
  ['Farmerswalk', 'farmers-carry'],
  ['Dumbbell flies', 'dumbbell-fly'],
  ['Cable flyes', 'cable-fly'],
  ['Kurzhantel-Flys', 'dumbbell-fly'],
  ['Standing calves raise', 'standing-calf-raise'],
  ['Lunges', 'forward-lunge'],
  ['Ausfallschritt', 'forward-lunge'],
  ['Ausfallschritte', 'forward-lunge'],
  ['Kreuzheben einbeinig', 'single-leg-romanian-deadlift'],
  ['Dips am Barren', 'dip'],
  ['Rudern am Kabelzug', 'seated-cable-row'],
  ['Shrimp squats', 'shrimp-squat'],
  ['Skater squat', 'intermediate-shrimp-squat'],
  ['Dragon pistols', 'dragon-squat'],
  ['Hip bridge', 'glute-bridge'],
  ['Brücke', 'glute-bridge'], // (as it always did: the full bridge is the "Volle Brücke")
  ['Wheel pose', 'bridge'],
  ['Bridge', undefined], // (a glute bridge or the full one)
  ['Wandliegestütze', 'wall-push-up'],
  ['RTO push-ups', 'rto-push-up'],
  ['Deficit handstand push-ups', 'deep-handstand-push-up'],
  ['Barrenstütz', 'dip'], // (as it always did)
  ['Stützhalte', 'support-hold'],
  ['Free handstand', 'freestanding-handstand'],
  ['Freier Handstand', 'freestanding-handstand'],
  ['Handstand', undefined], // (at the wall, facing it or not, or free)
  ['Planche', 'planche'],
  ['Stützwaage', 'planche'],
  ['Tucked planche', 'tuck-planche'],
  ['Planche push-up', undefined], // (neither the pseudo one nor a hold)
  ['One-arm rows', undefined], // (mostly with a dumbbell)
  ['One-arm dumbbell rows', 'one-arm-dumbbell-row'],
  ['Feet-elevated rows', 'elevated-row'],
  ['Chest-to-bar pull-ups', 'chest-to-bar-pull-up'],
  ['One-arm chin-ups', 'one-arm-pull-up'],
  ['Einarmige Klimmzüge', 'one-arm-pull-up'],
  ['Muscle-ups', undefined], // (on the bar or on rings)
  ['Ring muscle-ups', 'ring-muscle-up'],
  ['Hangwaage', 'front-lever'], // (as it always did)
  ['Hangwaage rücklings', 'back-lever'],
  ['L-sits', 'l-sit'],
  ['Winkelstütz', 'l-sit'],
  ['Grätschwinkelstütz', 'straddle-l-sit'],
  ['T2B', 'toes-to-bar'],
  ['Dragon flags', 'dragon-flag'],
  ['Single-leg flag', undefined], // (a dragon or a human one)
  ['Active hang', undefined], // (another exercise than the scapular pull-up)
  ['Assisted pull-up', undefined], // (by a band, or by a machine)
  ['Liegestuetz', undefined], // (only accents are dropped, not spelled out)
])('%s is %s', (name, id) => expect(libraryMatch(name)).toBe(id))

test.each(['Curl', 'Press', 'Row', 'Weighted pull-up 1RM', 'Max hangs: half crimp', 'Dips and push-ups', 'Leg day', '', ' – '])(
  '"%s" is none: the whole name must match',
  (name) => expect(libraryMatch(name)).toBeUndefined(),
)

test('"Leg curl" and "Biceps curl" are two', () => {
  expect(libraryMatch('Leg curls')).toBe('leg-curl')
  expect(libraryMatch('Bicep curls')).toBe('biceps-curl')
})

test('every name and other name in every language means its own exercise alone', () => {
  const wrong = everyStarter().flatMap(({ exercises }) =>
    exercises.flatMap(({ id, name, aliases = [] }) => [name, ...aliases].filter((called) => libraryMatch(called) !== id).map((called) => `${called}: ${id}`)),
  )
  expect(wrong).toEqual([])
})

test('suggestions: the exercises that look like a library one, each once, archived ones last; not a linked one nor another like it', () => {
  const own = [
    { name: 'Military press', archived: true, libraryId: null },
    { name: 'Dips', archived: false, libraryId: null },
    { name: 'Bar work', archived: false, libraryId: 'pull-up' },
    { name: 'Pull-ups', archived: false, libraryId: null }, // you have that one: Bar work
    { name: 'Plank', archived: false, libraryId: 'plank' },
    { name: 'Gardening', archived: false, libraryId: null },
    { name: 'Push-ups', archived: false }, // (a list saved on the phone before the ids)
  ]
  expect(librarySuggestions(own).map(({ exercise, libraryId }) => [exercise.name, libraryId])).toEqual([
    ['Dips', 'dip'],
    ['Push-ups', 'push-up'],
    ['Military press', 'overhead-press'],
  ])
})

test('the search finds by any name, in parts, with or without hyphens and plural s', () => {
  const finds = (query: string) => starterExercises.filter((exercise) => libraryFinds(exercise, query)).map((exercise) => exercise.id)
  expect(finds('military')).toEqual(['overhead-press'])
  expect(finds('one-leg squat')).toEqual(['pistol-squat', 'assisted-pistol-squat'])
  expect(finds('pullup')).toContain('weighted-pull-up')
  expect(finds('dips')).toContain('dip')
  expect(finds('flies')).toEqual(finds('fly'))
  expect(finds('flyes')).toEqual(finds('fly'))
  expect(finds('fly')).toContain('dumbbell-fly')
  expect(finds('calves')).toContain('standing-calf-raise')
  expect(finds('press bench')).toContain('bench-press')
  expect(finds('  ')).toHaveLength(starterExercises.length)
  expect(finds('zumba')).toEqual([])
})
