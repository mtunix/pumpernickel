// From training (fromTraining) and what today's plan still has to come (plannedTraining): from-training.ts.
import { fromTraining, manualCodes, minutesPerSetOf, plannedTraining, type TrainingInputs, type TrainingSource } from './from-training.ts'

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

test('an exercise with no Compendium entry, or no minutes, plans nothing; no kcal before the first weigh-in', () => {
  const planned = (sources: TrainingSource[], kg?: number) => plannedTraining(today(sources), kg).map((a) => [a.code, a.minutes, a.kcal])
  expect(planned([{ ...bouldering, code: '99999' }])).toEqual([])
  expect(planned([{ ...bouldering, minutesPerSet: 0, plan: { sets: '2', minutes: null, optional: false } }])).toEqual([])
  expect(planned([{ ...bouldering, plan: { sets: '1', minutes: 1, optional: false } }], 80)).toEqual([['15537', 1, 6.4]])
  expect(planned([bouldering])).toEqual([['15537', 60, null]])
})

test('only today has a plan still to come; activities logged by hand are those of source manual', () => {
  expect(plannedTraining({ ...today(), planned: false }, 80)).toEqual([])
  const activities = [
    { source: 'manual', code: '15537' },
    { source: 'training', code: '02054' },
    { source: 'manual', code: '12150' },
  ]
  expect(manualCodes(activities)).toEqual(['15537', '12150'])
})

describe('from training', () => {
  const strength = { description: 'resistance training', met: 3.5 }
  const climbing = { description: 'rock climbing, low-to-moderate', met: 5.8 }
  const calisthenics = { description: 'calisthenics, light', met: 2.8 }
  const exercise = (exerciseId: number, name: string, code: string, setsDone: number, plan: TrainingSource['plan'] = null): TrainingSource => ({
    exerciseId,
    name,
    code,
    minutesPerSet: code === '15537' ? 90 : 3,
    setsDone,
    skipped: false,
    plan,
  })
  const inputs = (overrides: TrainingInputs['overrides'] = []): TrainingInputs => ({
    sources: [
      exercise(7, 'Squats', '02054', 4),
      exercise(2, 'Pull-ups', '02054', 2),
      exercise(3, 'Bouldering', '15537', 1, { sets: '1', minutes: 120, optional: false }),
      exercise(5, 'Dips', '02054', 0),
    ],
    overrides,
    codes: { '02054': strength, '15537': climbing, '02024': calisthenics },
  })

  test('one activity per type: done sets × minutes per set, the exercises by id, kcal (MET − 1) × kg × hours', () => {
    expect(fromTraining(inputs(), 80)).toEqual([
      // (3.5 − 1) × 80 kg × 18 min; the plan's 120 min in all for the one session; (5.8 − 1) × 80 × 2 h
      { source: 'training', id: null, code: '02054', ...strength, minutes: 18, kcal: 60, note: 'Pull-ups, Squats', setMinutes: 18, overridden: false },
      { source: 'training', id: null, code: '15537', ...climbing, minutes: 120, kcal: 768, note: 'Bouldering', setMinutes: 120, overridden: false },
    ])
    expect(fromTraining(inputs(), undefined).map((a) => a.kcal)).toEqual([null, null]) // before the first weigh-in
  })

  test('the sets done of an exercise skipped after them (swapped halfway) count, one skipped without any not', () => {
    const { sources, ...rest } = inputs()
    const swapped = { ...rest, sources: sources.map((source) => ({ ...source, skipped: ['Squats', 'Dips'].includes(source.name) })) }
    expect(fromTraining(swapped, 80)).toEqual(fromTraining(inputs(), 80))
  })

  test('minutes set by hand win, also for a type without done sets; types without a Compendium entry are left out', () => {
    const activities = fromTraining(
      inputs([
        { code: '15537', minutes: 150 },
        { code: '02024', minutes: 20 },
        { code: '99999', minutes: 30 },
      ]),
      80,
    )
    expect(activities.map((a) => [a.code, a.minutes, a.kcal, a.note, a.setMinutes, a.overridden])).toEqual([
      ['02054', 18, 60, 'Pull-ups, Squats', 18, false],
      ['15537', 150, 960, 'Bouldering', 120, true],
      ['02024', 20, 48, '', 0, true],
    ])
  })

  test("a plan entry's minutes in all are spread over at least one set", () => {
    expect(minutesPerSetOf({ ...bouldering, plan: { sets: '0', minutes: 60, optional: false } })).toBe(60)
    expect(minutesPerSetOf({ ...bouldering, plan: { sets: '3–4', minutes: 60, optional: false } })).toBe(20)
    expect(minutesPerSetOf({ ...bouldering, plan: { sets: '1', minutes: null, optional: false } })).toBe(90)
  })
})
