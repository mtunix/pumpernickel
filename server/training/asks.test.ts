// What a day asks for (asksOf), a case per rule: every answer about a day is laid out from it (asks.ts). How many sets
// and which reps go over to the one swapped in is askedInstead's (shared/training/instead.test.ts).
import { asksOf } from './asks.ts'

const [bench, squats, pushUps, plank, bouldering] = [1, 2, 3, 4, 5]
/** By name, as they are read; the plank counts seconds, a bouldering session is no number of sets. */
const exercises = [
  { id: bench, name: 'Bench press', measure: 'reps', track: 'weighted' },
  { id: bouldering, name: 'Bouldering', measure: 'reps', track: 'climbs' },
  { id: plank, name: 'Plank', measure: 'seconds', track: 'amount' },
  { id: pushUps, name: 'Push-ups', measure: 'reps', track: 'amount' },
  { id: squats, name: 'Squats', measure: 'reps', track: 'weighted' },
]
const entry = { notes: 'slowly', optional: 0, minutes: 20 }
const benchEntry = { ...entry, exerciseId: bench, sets: '4', reps: '8–12' }
const squatsEntry = { ...entry, exerciseId: squats, sets: '3', reps: '5' }

type Sets = Record<number, number>
/** Exercise → the one done instead of it, or null: only skipped. */
type Skips = Record<number, number | null>

const asksWith = (entries: (typeof benchEntry)[], done: Sets, skips: Skips) =>
  asksOf({
    entries,
    logs: Object.entries(done).map(([id, setsDone]) => ({ exerciseId: Number(id), setsDone })),
    skips: Object.entries(skips).map(([id, insteadId]) => ({ exerciseId: Number(id), insteadId })),
    exercises,
  })

/** A day's rows as short lines: "(Bench press) 4 × 8–12, 1 done", "+ Push-ups 3 × 8–12, 0 done, for 1". */
const linesOf = (...on: Parameters<typeof asksWith>) =>
  asksWith(...on).exercises.map(({ exercise: { name }, extra, skipped, sets, reps, optional, setsDone, insteadOf }) =>
    [
      `${extra ? '+ ' : ''}${skipped ? `(${name})` : name}${sets && ` ${sets} × ${reps}`}${optional ? ' if you like' : ''}`,
      `${setsDone} done`,
      ...(insteadOf === undefined ? [] : [`for ${insteadOf}`]),
    ].join(', '),
  )

const plan = [benchEntry, squatsEntry]
const twice = [{ ...benchEntry, optional: 1 }, squatsEntry, { ...benchEntry, sets: '2', reps: '20' }]

test.each<[string, (typeof benchEntry)[], Sets, Skips, string[]]>([
  ['the plan, in its order, with what is done', plan, { [squats]: 2 }, {}, ['Bench press 4 × 8–12, 0 done', 'Squats 3 × 5, 2 done']],
  [
    'the extras after it, by name, asked for nothing',
    [squatsEntry],
    { [pushUps]: 0, [bench]: 2 },
    {},
    ['Squats 3 × 5, 0 done', '+ Bench press, 2 done', '+ Push-ups, 0 done'],
  ],
  ['one skipped, with the sets it has', plan, { [bench]: 1 }, { [bench]: null }, ['(Bench press) 4 × 8–12, 1 done', 'Squats 3 × 5, 0 done']],
  [
    'no extra as skipped, nor what is not on the day',
    plan.slice(1),
    { [bench]: 1 },
    { [bench]: null, [plank]: null },
    ['Squats 3 × 5, 0 done', '+ Bench press, 1 done'],
  ],
  [
    'one planned twice in both its places',
    twice,
    { [bench]: 1 },
    { [bench]: null },
    ['(Bench press) 4 × 8–12 if you like, 1 done', 'Squats 3 × 5, 0 done', '(Bench press) 2 × 20, 1 done'],
  ],
  [
    'one swapped in after the planned one, for what that had still to do',
    plan,
    { [bench]: 1, [pushUps]: 2 },
    { [bench]: pushUps },
    ['(Bench press) 4 × 8–12, 1 done', '+ Push-ups 3 × 8–12, 2 done, for 1', 'Squats 3 × 5, 0 done'],
  ],
  [
    'of one planned twice the first entry, also an optional one',
    twice,
    { [pushUps]: 0 },
    { [bench]: pushUps },
    ['(Bench press) 4 × 8–12 if you like, 0 done', '+ Push-ups 4 × 8–12 if you like, 0 done, for 1', 'Squats 3 × 5, 0 done', '(Bench press) 2 × 20, 0 done'],
  ],
  [
    'nothing of one whose sets are done',
    plan,
    { [bench]: 4, [pushUps]: 0 },
    { [bench]: pushUps },
    ['(Bench press) 4 × 8–12, 4 done', '+ Push-ups, 0 done, for 1', 'Squats 3 × 5, 0 done'],
  ],
  [
    'nothing of one planned without a number of sets',
    [{ ...benchEntry, sets: '' }],
    { [pushUps]: 0 },
    { [bench]: pushUps },
    ['(Bench press), 0 done', '+ Push-ups, 0 done, for 1'],
  ],
  [
    'two swapped in, each after its own',
    plan,
    { [pushUps]: 0, [plank]: 0 },
    { [bench]: plank, [squats]: pushUps },
    ['(Bench press) 4 × 8–12, 0 done', '+ Plank 4 × , 0 done, for 1', '(Squats) 3 × 5, 0 done', '+ Push-ups 3 × 5, 0 done, for 2'],
  ],
  [
    'one the plan has that day itself in its own place, with its own sets',
    plan,
    { [squats]: 0 },
    { [bench]: squats },
    ['(Bench press) 4 × 8–12, 0 done', 'Squats 3 × 5, 0 done'],
  ],
  [
    'an extra like any, done instead of what is not planned that day',
    [squatsEntry],
    { [bench]: 0, [pushUps]: 0 },
    { [bench]: pushUps },
    ['Squats 3 × 5, 0 done', '+ Bench press, 0 done', '+ Push-ups, 0 done'],
  ],
])('a day has %s', (_what, entries, done, skips, lines) => {
  expect(linesOf(entries, done, skips)).toEqual(lines)
})

test('the entry taken over is told, also once its sets are done; none where the two count otherwise', () => {
  const takenOver = (entries: (typeof benchEntry)[], done: Sets, instead: number) => {
    const row = asksWith(entries, { ...done, [instead]: 0 }, { [bench]: instead }).exercises.find(({ exercise }) => exercise.id === instead)
    return row?.takesOver
  }
  expect(takenOver(plan, { [bench]: 4 }, plank)).toBe(benchEntry)
  expect(takenOver(plan, {}, bouldering)).toBeUndefined()
  expect(takenOver([{ ...benchEntry, sets: '' }], {}, pushUps)).toBeUndefined()
  expect(takenOver(plan, {}, squats)).toBeUndefined() // (planned itself)
})

test('what was skipped is told of every exercise, on the day or not; a log row without a set is one', () => {
  const { exercises: rows, skips } = asksWith(plan, { [bench]: 0, [pushUps]: 1 }, { [pushUps]: null, [plank]: null })
  expect(skips).toEqual(new Set([pushUps, plank]))
  expect(rows.map(({ logged }) => logged)).toEqual([true, false, true])
})
