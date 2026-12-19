import {
  activityKcal,
  adaptiveBase,
  adaptiveTdee,
  ageOn,
  bmr,
  dailyDeficit,
  dayTarget,
  macroTargets,
  nutrientTargets,
  paceKgPerWeek,
  roundEaten,
  slope,
  type AdaptiveDay,
} from './energy.ts'

describe('age', () => {
  test('counts full years, the birthday itself included', () => {
    expect(ageOn('1990-11-17', '2026-11-16')).toBe(35)
    expect(ageOn('1990-11-17', '2026-11-17')).toBe(36)
    expect(ageOn('1990-02-28', '2026-12-31')).toBe(36)
  })
})

describe('BMR (Mifflin-St Jeor)', () => {
  test('for a man: 10 × kg + 6.25 × cm − 5 × age + 5', () => {
    expect(bmr({ sex: 'male', kg: 80, heightCm: 180, age: 36 })).toBe(800 + 1125 - 180 + 5)
  })

  test('for a woman: the same − 161', () => {
    expect(bmr({ sex: 'female', kg: 60, heightCm: 165, age: 30 })).toBe(600 + 1031.25 - 150 - 161)
  })
})

describe('daily deficit', () => {
  test('a rate of 0.5 % body weight per week at 80 kg is 0.4 kg × 7,700 / 7', () => {
    expect(dailyDeficit({ goal: 'cut', goalMode: 'rate', ratePct: 0.5, fixedKcal: 0 }, 80)).toBeCloseTo(440)
  })

  test('gaining gives a surplus, maintaining nothing', () => {
    expect(dailyDeficit({ goal: 'gain', goalMode: 'rate', ratePct: 0.25, fixedKcal: 0 }, 80)).toBeCloseTo(-220)
    expect(dailyDeficit({ goal: 'maintain', goalMode: 'rate', ratePct: 0.5, fixedKcal: 300 }, 80)).toBe(0)
  })

  test('a fixed kcal deficit does not depend on weight', () => {
    expect(dailyDeficit({ goal: 'cut', goalMode: 'kcal', ratePct: 0.5, fixedKcal: 300 }, 80)).toBe(300)
    expect(dailyDeficit({ goal: 'gain', goalMode: 'kcal', ratePct: 0.5, fixedKcal: 250 }, 80)).toBe(-250)
  })
})

describe('pace', () => {
  test('a rate is that % of body weight a week, losing negative', () => {
    expect(paceKgPerWeek({ goal: 'cut', goalMode: 'rate', ratePct: 0.5, fixedKcal: 0 }, 80)).toBeCloseTo(-0.4, 6)
    expect(paceKgPerWeek({ goal: 'gain', goalMode: 'rate', ratePct: 0.25, fixedKcal: 0 }, 80)).toBeCloseTo(0.2, 6)
  })

  test('a fixed kcal amount is kcal × 7 / 7,700 a week at any weight', () => {
    expect(paceKgPerWeek({ goal: 'cut', goalMode: 'kcal', ratePct: 0.5, fixedKcal: 550 }, 80)).toBeCloseTo(-0.5, 6)
    expect(paceKgPerWeek({ goal: 'gain', goalMode: 'kcal', ratePct: 0.5, fixedKcal: 385 }, 60)).toBeCloseTo(0.35, 6)
  })

  test('maintaining has none', () => {
    expect(paceKgPerWeek({ goal: 'maintain', goalMode: 'rate', ratePct: 0.5, fixedKcal: 300 }, 80)).toBe(0)
    expect(paceKgPerWeek({ goal: 'maintain', goalMode: 'kcal', ratePct: 0.5, fixedKcal: 300 }, 80)).toBe(0)
  })
})

describe('activity kcal', () => {
  test('(MET − 1) × kg × hours', () => {
    expect(activityKcal(3.5, 80, 30)).toBe(100)
    expect(activityKcal(8.8, 75, 90)).toBeCloseTo(877.5)
  })

  test('never below zero', () => {
    expect(activityKcal(1, 80, 60)).toBe(0)
    expect(activityKcal(0.9, 80, 60)).toBe(0)
  })
})

describe('day target', () => {
  test('base − deficit + share × activity kcal', () => {
    expect(dayTarget({ base: 2500, deficit: 440, activityKcal: 300, activityShare: 0.5 })).toBe(2210)
    expect(dayTarget({ base: 2500, deficit: -200, activityKcal: 0, activityShare: 0.5 })).toBe(2700)
  })
})

describe('macro targets', () => {
  test('per kg: protein and fat from body weight, carbs fill the rest', () => {
    const macros = macroTargets({ macroMode: 'perKg', proteinPerKg: 2, fatPerKg: 0.8 }, 2400, 80)
    expect(macros.proteinG).toBe(160)
    expect(macros.fatG).toBe(64)
    expect(macros.carbsG).toBeCloseTo((2400 - 640 - 576) / 4)
    expect(macros.ratio.protein).toBeCloseTo((640 / 2400) * 100)
    expect(macros.ratio.fat).toBeCloseTo(24)
    expect(macros.ratio.protein + macros.ratio.carbs + macros.ratio.fat).toBeCloseTo(100)
  })

  test('per kg: carbs never go below zero', () => {
    const macros = macroTargets({ macroMode: 'perKg', proteinPerKg: 2, fatPerKg: 0.8 }, 1000, 80)
    expect(macros.carbsG).toBe(0)
    expect(macros.ratio.carbs).toBe(0)
  })

  test('ratio: % of the day target', () => {
    const macros = macroTargets({ macroMode: 'ratio', proteinPct: 30, carbsPct: 40, fatPct: 30 }, 2000, 80)
    expect(macros.proteinG).toBe(150)
    expect(macros.carbsG).toBe(200)
    expect(macros.fatG).toBeCloseTo(66.67)
    expect(macros.ratio).toEqual({ protein: expect.closeTo(30), carbs: expect.closeTo(40), fat: expect.closeTo(30) })
  })

  test('a target of 0 kcal has a ratio of 0 %, not NaN', () => {
    expect(macroTargets({ macroMode: 'ratio', proteinPct: 30, carbsPct: 40, fatPct: 30 }, 0, 80).ratio).toEqual({ protein: 0, carbs: 0, fat: 0 })
  })
})

describe('nutrient targets', () => {
  test('sugar and saturated fat limits are % of kcal', () => {
    expect(nutrientTargets({ fibreMinG: 30, saltMaxG: 6, sugarMaxPct: 10, saturatedFatMaxPct: 10 }, 2000)).toEqual({
      fibreMinG: 30,
      saltMaxG: 6,
      sugarMaxG: 50,
      saturatedFatMaxG: expect.closeTo(22.22),
    })
  })
})

describe('least-squares slope', () => {
  test('of points on a line is its slope', () => {
    expect(slope([0, 1, 2, 3].map((x) => ({ x, y: 80 - 0.1 * x })))).toBeCloseTo(-0.1)
  })

  test('evens out noise', () => {
    expect(
      slope([
        { x: 0, y: 1 },
        { x: 1, y: 3 },
        { x: 2, y: 2 },
        { x: 3, y: 4 },
      ]),
    ).toBeCloseTo(0.8)
  })

  test('of a single x is 0', () => {
    expect(slope([{ x: 1, y: 5 }])).toBe(0)
  })
})

describe('adaptive TDEE', () => {
  /** 28 days losing 0.05 kg a day while eating 2,200 kcal, with 300 kcal of activity every other day. */
  function window(change: (day: AdaptiveDay, i: number) => Partial<AdaptiveDay> = () => ({})) {
    return Array.from({ length: 28 }, (_, i) => {
      const day = { intakeKcal: 2200, complete: true, weightAvg: 80 - 0.05 * i, activityKcal: i % 2 ? 0 : 300 }
      return { ...day, ...change(day, i) }
    })
  }

  test('is the mean intake minus the weight trend in kcal', () => {
    const estimate = adaptiveTdee(window())
    expect(estimate.tdee).toBeCloseTo(2200 + 0.05 * 7700)
    expect(estimate).toMatchObject({ meanIntake: 2200, kgPerWeek: expect.closeTo(-0.35), completeDays: 28, days: 28 })
  })

  test('gives the mean activity of all days, complete or not', () => {
    expect(adaptiveTdee(window())).toMatchObject({ meanActivityKcal: 150 })
    expect(adaptiveTdee(window((_, i) => (i < 4 ? { complete: false, activityKcal: 1200 } : {})))).toMatchObject({ meanActivityKcal: 300 })
  })

  test('counts the intake of complete days only', () => {
    const estimate = adaptiveTdee(window((_, i) => (i < 4 ? { complete: false, intakeKcal: 500 } : {})))
    expect(estimate.tdee).toBeCloseTo(2585)
    expect(estimate.completeDays).toBe(24)
  })

  test('needs at least 21 days', () => {
    expect(adaptiveTdee(window().slice(0, 20))).toMatchObject({ tdee: null, reason: 'tooFewDays' })
    expect(adaptiveTdee(window().slice(0, 21)).tdee).toBeCloseTo(2585)
  })

  test('needs about 80 % complete days', () => {
    expect(adaptiveTdee(window((_, i) => ({ complete: i >= 5 }))).tdee).not.toBeNull() // 23 of 28
    expect(adaptiveTdee(window((_, i) => ({ complete: i >= 6 })))).toMatchObject({ tdee: null, reason: 'tooFewCompleteDays' })
  })

  test('takes exactly 80 % complete days', () => {
    expect(adaptiveTdee(window((_, i) => ({ complete: i >= 5 })).slice(0, 25)).tdee).not.toBeNull() // 20 of 25
  })

  test('needs enough weight averages, and skips the days without one', () => {
    expect(adaptiveTdee(window((_, i) => ({ weightAvg: i < 15 ? null : 80 })))).toMatchObject({ reason: 'tooFewWeights' })
    expect(adaptiveTdee(window((day, i) => (i % 2 ? { weightAvg: null } : {}))).tdee).toBeCloseTo(2585)
  })
})

describe('adaptive base', () => {
  test('takes the credited share of the usual activity off the TDEE', () => {
    expect(adaptiveBase({ tdee: 2700, meanActivityKcal: 400, activityShare: 0.25 })).toBe(2600)
    expect(adaptiveBase({ tdee: 2700, meanActivityKcal: 400, activityShare: 0 })).toBe(2700)
  })

  test('makes the targets of a window like the estimate average TDEE − deficit', () => {
    const activity = [0, 800, 0, 400, 1200, 0, 0] // mean 342.9
    const meanActivityKcal = activity.reduce((sum, kcal) => sum + kcal, 0) / activity.length
    const base = adaptiveBase({ tdee: 2700, meanActivityKcal, activityShare: 0.5 })
    const targets = activity.map((activityKcal) => dayTarget({ base, deficit: 440, activityKcal, activityShare: 0.5 }))
    expect(targets.reduce((sum, kcal) => sum + kcal, 0) / targets.length).toBeCloseTo(2700 - 440)
    expect(targets[4]).toBeGreaterThan(targets[0]) // a day with more activity still gets more
  })
})

describe('eaten, as shown', () => {
  test('kcal and grams whole, salt to 0.1 g', () => {
    const eaten = { kcal: 2450.6, protein: 120.4, carbs: 250.5, fat: 80.49, fibre: 29.7, sugar: 40.2, saturatedFat: 20.8, salt: 5.46 }
    expect(roundEaten(eaten)).toEqual({ kcal: 2451, protein: 120, carbs: 251, fat: 80, fibre: 30, sugar: 40, saturatedFat: 21, salt: 5.5 })
  })
})
