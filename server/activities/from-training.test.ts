// What today's plan still has to come (plannedTraining, from-training.ts): Planned.
import { plannedTraining, type TrainingInputs } from './from-training.ts'

const bouldering = { exerciseId: 3, name: 'Bouldering', code: '15537', minutesPerSet: 90, setsDone: 0, skipped: false, plan: { sets: '1', minutes: 60, optional: false } }
const today = (sources = [bouldering]): TrainingInputs => ({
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
