import { dayActivities, dayEnergy, weekLine, type DayActivity, type DayInputs, type EnergySettings } from './day-energy.ts'
import type { TrainingSource } from './activities/from-training.ts'
import { noNutrients } from './diary/rules.ts'

const settings: EnergySettings = {
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 180,
  pal: 1.4,
  goal: 'cut',
  goalMode: 'rate',
  ratePct: 0.5,
  fixedKcal: 500,
  macroMode: 'perKg',
  proteinPerKg: 2,
  fatPerKg: 0.8,
  proteinPct: 30,
  carbsPct: 40,
  fatPct: 30,
  activityShare: 0.5,
  fibreMinG: 30,
  saltMaxG: 6,
  sugarMaxPct: 10,
  saturatedFatMaxPct: 10,
  tdeeMode: 'formula',
  adaptiveBaseKcal: null,
  adaptiveActivityKcal: null,
}
/** A target of 2,000 kcal without activities, whose kcal all count. */
const flat: Partial<EnergySettings> = { goal: 'maintain', tdeeMode: 'adaptive', adaptiveBaseKcal: 2000, activityShare: 1 }

const logged = (kcal: number, code = '17200'): DayActivity => ({
  source: 'manual',
  id: 1,
  code,
  description: code,
  met: 3.5,
  minutes: 60,
  kcal,
  note: '',
  setMinutes: null,
  overridden: false,
})

/** Two exercises of 13 min a set at 2 MET, one set each planned today: 1 × 80 kg × 13/60 h = 17.33 kcal a set. */
const session = (setsDone: number) => {
  const source = (exerciseId: number, code: string): TrainingSource => ({
    exerciseId,
    name: `Exercise ${exerciseId}`,
    code,
    minutesPerSet: 13,
    setsDone,
    skipped: false,
    plan: { sets: '1', minutes: null, optional: false },
  })
  return {
    sources: [source(1, 'a'), source(2, 'b')],
    overrides: [],
    codes: { a: { description: 'a', met: 2 }, b: { description: 'b', met: 2 } },
    planned: true,
  }
}

const inputs = (given: Partial<Omit<DayInputs, 'settings'>> & { settings?: Partial<EnergySettings> } = {}): DayInputs => ({
  date: '2026-11-10',
  kg: 80,
  training: { sources: [], overrides: [], codes: {} },
  manual: [],
  eaten: noNutrients,
  ...given,
  settings: { ...settings, ...given.settings },
})

test('a day without activities: base − deficit, what is left of it, macros, limits and pace', () => {
  const eaten = { ...noNutrients, kcal: 420.4, protein: 18.4, salt: 1.26 }
  expect(dayEnergy(inputs({ eaten }))).toEqual({
    activities: [],
    planned: [],
    eaten: { ...noNutrients, kcal: 420, protein: 18, salt: 1.3 },
    bmr: 1750, // 800 + 1,125 − 180 + 5
    tdeeSource: 'formula',
    formulaBase: 2450,
    base: 2450,
    usualActivityKcal: 0,
    deficit: 440, // 0.5 % of 80 kg × 7,700 / 7
    activityKcal: 0,
    creditedActivityKcal: 0,
    plannedKcal: 0,
    creditedPlannedKcal: 0,
    target: 2010,
    left: 1590,
    macros: { proteinG: 160, carbsG: 199, fatG: 64, ratio: { protein: 32, carbs: 40, fat: 29 } },
    nutrients: { fibreMinG: 30, saltMaxG: 6, sugarMaxG: 50, saturatedFatMaxG: 22 },
    pace: { kgPerWeek: -0.4, pctPerWeek: -0.5 },
  })
})

test('an accepted estimate is the base, less the share of its usual activity; a goal in kcal; gaining', () => {
  const adaptive = { tdeeMode: 'adaptive', adaptiveBaseKcal: 2600.4, adaptiveActivityKcal: 400, goal: 'gain', goalMode: 'kcal', fixedKcal: 300 } as const
  expect(dayEnergy(inputs({ settings: adaptive }))).toMatchObject({
    tdeeSource: 'adaptive',
    formulaBase: 2450,
    base: 2400,
    usualActivityKcal: 200,
    deficit: -300,
    target: 2700,
    pace: { kgPerWeek: 0.27, pctPerWeek: 0.34 },
  })
})

describe('400 kcal of activity on a target of 2,000 raise', () => {
  const both = (macros: Partial<EnergySettings>) => [[], [logged(400)]].map((manual) => dayEnergy(inputs({ manual, settings: { ...flat, ...macros } })))

  test('the target, the limits in % of it, and with macros per kg the carbs alone', () => {
    const [rest, active] = both({ macroMode: 'perKg' })
    expect(rest).toMatchObject({ target: 2000, macros: { proteinG: 160, carbsG: 196, fatG: 64 }, nutrients: { sugarMaxG: 50, saturatedFatMaxG: 22 } })
    expect(active).toMatchObject({ target: 2400, macros: { proteinG: 160, carbsG: 296, fatG: 64 }, nutrients: { sugarMaxG: 60, saturatedFatMaxG: 27 } })
    expect(active.nutrients).toMatchObject({ fibreMinG: 30, saltMaxG: 6 })
  })

  test('with macros as a ratio all three', () => {
    const [rest, active] = both({ macroMode: 'ratio' })
    expect(rest.macros).toEqual({ proteinG: 150, carbsG: 200, fatG: 67, ratio: { protein: 30, carbs: 40, fat: 30 } })
    expect(active.macros).toEqual({ proteinG: 180, carbsG: 240, fatG: 80, ratio: { protein: 30, carbs: 40, fat: 30 } })
  })
})

test('activities show rounded one by one; their sum is of the unrounded kcal, and so is the share added to the target', () => {
  const day = dayEnergy(inputs({ manual: [logged(35.4), logged(25.4), logged(10.4)], settings: { ...flat, activityShare: 0.5 } }))
  expect(day.activities.map((a) => a.kcal)).toEqual([35, 25, 10])
  expect(day).toMatchObject({ activityKcal: 71, creditedActivityKcal: 36, target: 2036 }) // 71.2, 35.6
})

describe('Planned', () => {
  const energyOf = (given: Parameters<typeof inputs>[0]) => dayEnergy(inputs({ settings: flat, ...given }))

  test('counts in the target until it is done, then as an activity: the target stays, and nothing is left over from rounding the items', () => {
    const planned = energyOf({ training: session(0) })
    expect(planned.planned.map((a) => a.kcal)).toEqual([17, 17])
    expect(planned).toMatchObject({ activities: [], activityKcal: 0, plannedKcal: 35, creditedPlannedKcal: 35, target: 2035 })

    const done = energyOf({ training: session(1) })
    expect(done.activities.map((a) => [a.source, a.kcal])).toEqual([
      ['training', 17],
      ['training', 17],
    ])
    expect(done).toMatchObject({ planned: [], activityKcal: 35, plannedKcal: 0, creditedPlannedKcal: 0, target: 2035 })
  })

  test('an activity of its type logged by hand takes its place', () => {
    const day = energyOf({ training: session(0), manual: [logged(100, 'a')] })
    expect(day.planned.map((a) => a.code)).toEqual(['b'])
    expect(day).toMatchObject({ activityKcal: 100, plannedKcal: 17, target: 2117 })
  })
})

test('before the first weigh-in there are the activities, without kcal', () => {
  const { activities, planned } = dayActivities({ training: session(0), kg: undefined, manual: [] })
  expect([activities, planned.map((a) => [a.minutes, a.kcal])]).toEqual([
    [],
    [
      [13, null],
      [13, null],
    ],
  ])
})

test('the weekly line: a day without a target adds none, what was eaten on it counts', () => {
  const days = [
    { date: '2026-11-09', target: null, eaten: 300 },
    { date: '2026-11-10', target: 2000, eaten: 1500 },
  ]
  expect(weekLine(days)).toEqual({ target: 2000, eaten: 1800, left: 200, days })
})
