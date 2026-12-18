// What today's plan still has to come (plannedTraining, from-training.ts): Planned.
import { plannedTraining, type TrainingInputs, type TrainingSource } from './from-training.ts'

const bouldering: TrainingSource = {
  exerciseId: 3,
  name: 'Bouldering',
  code: '15537',
  minutesPerSet: 90,
  setsDone: 0,
  skipped: false,
  plan: { sets: '1', minutes: 60, optional: false },
}
const today = (sources: TrainingSource[] = [bouldering]): TrainingInputs => ({
  sources,
  overrides: [],
  codes: { '15537': { description: 'rock climbing, low-to-moderate', met: 5.8 } },
  planned: true,
})

test('a type logged by hand that day (an activity of the same code) counts as logged: nothing planned for it', () => {
  // 60 min of bouldering planned: (5.8 − 1) × 80 kg × 1 h = 384 kcal, until climbing is logged as an activity.
  expect(plannedTraining(today(), 80).map((a) => [a.code, a.minutes, a.kcal])).toEqual([['15537', 60, 384]])
  expect(plannedTraining(today(), 80, ['15537'])).toEqual([])
  expect(plannedTraining(today(), 80, ['02054'])).toHaveLength(1) // another type
})

test("what is still to come: the lower end of the planned sets minus those done, at the plan's minutes spread over that lower end", () => {
  const minutes = (sources: TrainingInputs['sources'], overrides: TrainingInputs['overrides'] = []) =>
    plannedTraining({ ...today(sources), overrides }, 80).map((a) => [a.code, a.minutes, a.note])
  const planned = { sets: '1', minutes: 60 as number | null, optional: false }
  const entry = (plan: Partial<typeof planned>, more: Partial<TrainingSource> = {}): TrainingSource => ({
    ...bouldering,
    ...more,
    plan: { ...planned, ...plan },
  })
  // "3–4" × 60 min in all: 20 a set (the lower end); one done, two to come.
  expect(minutes([entry({ sets: '3–4' }, { setsDone: 1 })])).toEqual([['15537', 40, 'Bouldering']])
  // No minutes in all: the exercise's minutes per set.
  expect(minutes([entry({ sets: '2', minutes: null })])).toEqual([['15537', 180, 'Bouldering']])
  // No number: one set. "0": nothing to come (and no division by 0).
  expect(minutes([entry({ sets: '' })])).toEqual([['15537', 60, 'Bouldering']])
  expect(minutes([entry({ sets: '0' })])).toEqual([])
  // More done than planned: nothing, never less than nothing.
  expect(minutes([entry({ sets: '1' }, { setsDone: 3 })])).toEqual([])
  // Skipped (also with sets done), optional, or minutes set by hand that day (0 too): nothing planned.
  expect(
    minutes([entry({}, { skipped: true }), entry({ sets: '2' }, { exerciseId: 5, skipped: true, setsDone: 1 }), entry({ optional: true }, { exerciseId: 4 })]),
  ).toEqual([])
  expect(minutes([entry({})], [{ code: '15537', minutes: 0 }])).toEqual([])
  // Two exercises of one type: one line, their minutes added, both named (by id); one of them done: only the other.
  expect(minutes([entry({}, { exerciseId: 9, name: 'Board' }), entry({ minutes: 30 })])).toEqual([['15537', 90, 'Bouldering, Board']])
  expect(minutes([entry({}, { exerciseId: 9, name: 'Board', setsDone: 3 }), entry({ minutes: 30 })])).toEqual([['15537', 30, 'Bouldering']]) // (more done than planned takes nothing from the other)
})
