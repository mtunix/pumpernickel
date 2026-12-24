import type { Nutrients } from '../food-data/item.ts'
import { amountFrom, changedEntry, findCombos, findFoods, InputError, quickFrom, scale, snapshot, totals, type Logged } from './rules.ts'

const none: Nutrients = { kcal: 0, protein: 0, carbs: 0, sugar: 0, fat: 0, saturatedFat: 0, fibre: 0, salt: 0 }
const nutrients = (values: Partial<Nutrients>): Nutrients => ({ ...none, ...values })

const food = (extra: Partial<Logged> = {}): Logged => ({
  quick: false,
  name: 'Skyr',
  amount: 100,
  portionName: null,
  portionCount: null,
  nutrients: nutrients({ kcal: 100, protein: 10, fibre: null }),
  portions: [{ name: 'Becher', amount: 150 }],
  ...extra,
})

test('scaling keeps unknown values unknown; the API sends 2 decimals, totals 1 (unknown counts as 0)', () => {
  expect(scale(nutrients({ kcal: 100, fibre: null }), 1.5)).toMatchObject({ kcal: 150, fibre: null })
  expect(snapshot(nutrients({ kcal: 33.33333, salt: 0.005, fibre: null }))).toMatchObject({ kcal: 33.33, salt: 0.01, fibre: null })
  expect(totals([{ nutrients: nutrients({ kcal: 10.04, protein: null }) }, { nutrients: nutrients({ kcal: 10.04, protein: 2.26 }) }])).toMatchObject({
    kcal: 20.1,
    protein: 2.3,
  })
  expect(totals([])).toEqual(none)
})

test('an amount, or a number of portions of the food (one by default)', () => {
  expect(amountFrom({ amount: 80 }, [])).toEqual({ amount: 80, portionName: null, portionCount: null })
  expect(amountFrom({ portionName: 'Becher', portionCount: 2 }, food().portions)).toEqual({ amount: 300, portionName: 'Becher', portionCount: 2 })
  expect(amountFrom({ portionName: 'Becher' }, food().portions)).toMatchObject({ amount: 150, portionCount: 1 })
  expect(amountFrom({ amount: 80, portionName: '' }, food().portions)).toEqual({ amount: 80, portionName: null, portionCount: null }) // no portion
  expect(() => amountFrom({ amount: 0 }, [])).toThrow('Enter the amount.')
  expect(() => amountFrom({ portionName: 'Becher', portionCount: -1 }, food().portions)).toThrow('Enter how many portions.')
  expect(() => amountFrom({ portionName: 'Glas' }, food().portions)).toThrow(InputError)
})

test('an amount is at most 100,000 g or ml, also one worked out from portions', () => {
  const limit = 'An amount is at most 100,000 g or ml.'
  expect(amountFrom({ amount: 100_000 }, []).amount).toBe(100_000)
  for (const amount of [100_000.1, 1e9, 1e308, Infinity]) expect(() => amountFrom({ amount }, []), String(amount)).toThrow(limit)
  expect(amountFrom({ portionName: 'Becher', portionCount: 600 }, food().portions).amount).toBe(90_000)
  for (const portionCount of [667, 1e308])
    expect(() => amountFrom({ portionName: 'Becher', portionCount }, food().portions), String(portionCount)).toThrow(limit)
  expect(() => changedEntry(food(), { amount: 100_001 })).toThrow(limit)
  // One stored above it before: unchanged with its meal, and changed to less.
  const before = food({ amount: 1e9, nutrients: nutrients({ kcal: 1e9 }) })
  expect(changedEntry(before, { meal: 'lunch' }).amount).toBe(1e9)
  expect(changedEntry(before, { amount: 100 })).toMatchObject({ amount: 100, nutrients: { kcal: 100 } })
})

test('a quick add without kcal counts them from the macros (4/4/9); given kcal win', () => {
  expect(quickFrom({ nutrients: { protein: 30, carbs: 80, fat: 25.3 } }).nutrients.kcal).toBe(668)
  expect(quickFrom({ nutrients: { fat: 10 } }).nutrients).toMatchObject({ kcal: 90, protein: null, carbs: null })
  expect(quickFrom({ nutrients: { kcal: 700, protein: 30 } }).nutrients.kcal).toBe(700)
  expect(quickFrom({ nutrients: { kcal: null, protein: 0 } }).nutrients.kcal).toBe(0)
})

test('a quick add: the name trimmed or "Quick add", kcal needed, no negative values', () => {
  expect(quickFrom({ name: '  Riegel ', nutrients: { kcal: 250 } })).toEqual({
    name: 'Riegel',
    nutrients: { kcal: 250, protein: null, carbs: null, sugar: null, fat: null, saturatedFat: null, fibre: null, salt: null },
  })
  expect(quickFrom({ name: '  ', nutrients: { kcal: 1 } }).name).toBe('Quick add')
  expect(() => quickFrom({ nutrients: { sugar: 3 } })).toThrow('Enter the kcal or the macros.')
  expect(() => quickFrom({ nutrients: { kcal: 1, fat: -1 } })).toThrow('fat must be a number of 0 or more.')
  for (const kcal of ['250', NaN, Infinity]) expect(() => quickFrom({ nutrients: { kcal } })).toThrow('kcal must be a number of 0 or more.')
})

describe('changing an entry', () => {
  test('a new amount scales its own snapshot', () => {
    expect(changedEntry(food(), { amount: 50 })).toEqual({
      name: 'Skyr',
      amount: 50,
      portionName: null,
      portionCount: null,
      nutrients: nutrients({ kcal: 50, protein: 5, fibre: null }),
    })
  })

  test("portions of the food, and the portion it was logged with even when the food doesn't have it any more", () => {
    expect(changedEntry(food(), { portionName: 'Becher', portionCount: 2 })).toMatchObject({
      amount: 300,
      portionName: 'Becher',
      portionCount: 2,
      nutrients: { kcal: 300 },
    })
    const asSlices = food({ amount: 120, portionName: 'Scheibe', portionCount: 3, portions: [], nutrients: nutrients({ kcal: 120 }) })
    expect(changedEntry(asSlices, { portionName: 'Scheibe', portionCount: 1 })).toMatchObject({ amount: 40, portionName: 'Scheibe', nutrients: { kcal: 40 } })
    expect(changedEntry(asSlices, { amount: 60 })).toMatchObject({ amount: 60, portionName: null, portionCount: null, nutrients: { kcal: 60 } })
    expect(() => changedEntry(asSlices, { portionName: 'Glas' })).toThrow('The food has no portion "Glas".') // not the one it was logged with
  })

  test('a quick add takes a name and nutrients, merged into its own; nothing else changes it', () => {
    const quick = food({ quick: true, name: 'Bar', amount: null, portions: [], nutrients: nutrients({ kcal: 200, protein: 20 }) })
    expect(changedEntry(quick, { name: ' Riegel ', nutrients: { kcal: 250 } })).toMatchObject({
      name: 'Riegel',
      amount: null,
      nutrients: { kcal: 250, protein: 20 },
    })
    expect(changedEntry(quick, { name: '' }).name).toBe('Quick add')
    expect(changedEntry(quick, { amount: 50 })).toMatchObject({ name: 'Bar', amount: null, nutrients: { kcal: 200 } })
    expect(changedEntry(quick, { nutrients: { kcal: null } }).nutrients.kcal).toBe(80) // counted from its 20 g protein
    expect(() => changedEntry(quick, { nutrients: { kcal: null, protein: null, carbs: null, fat: null } })).toThrow('Enter the kcal or the macros.')
  })

  test('only the meal, or input the server refuses', () => {
    expect(changedEntry(food(), { meal: 'lunch' })).toMatchObject({ amount: 100, nutrients: { kcal: 100 } })
    expect(() => changedEntry(food(), { amount: -5 })).toThrow(InputError)
    expect(() => changedEntry(food(), { portionName: 'Glas' })).toThrow('The food has no portion "Glas".')
  })
})

describe('search', () => {
  const yours = (name: string, uses: number, lastUsed: string | null = null, brand: string | null = null) => ({ name, brand, uses, lastUsed })

  test('your foods: every word (short ones start a word), folded; most used, most recent, starting with the first word, shorter', () => {
    const foods = [
      yours('Müsli Schoko', 2, '2026-11-01'),
      yours('Apfelmus', 2, '2026-11-02'),
      yours('Bio Apfel', 1),
      yours('Apfel', 1),
      yours('Skyr', 0, null, 'Arla'),
    ]
    expect(findFoods(foods, 'apfel').map((f) => f.name)).toEqual(['Apfelmus', 'Apfel', 'Bio Apfel'])
    expect(findFoods(foods, 'musli').map((f) => f.name)).toEqual(['Müsli Schoko'])
    expect(findFoods(foods, 'ar').map((f) => f.name)).toEqual(['Skyr']) // the brand
    expect(findFoods(foods, 'ap').map((f) => f.name)).toEqual(['Apfelmus', 'Apfel', 'Bio Apfel'])
    expect(findFoods(foods, 'fel')).toHaveLength(3)
    expect(findFoods(foods, 'pf')).toEqual([]) // under 3 letters: only at the start of a word
    expect(findFoods(foods, '')).toHaveLength(5)
  })

  test('your foods: uses decide before recency, recency before the first word, the first word before length', () => {
    const foods = [
      yours('Apfelstrudel mit Vanille', 0),
      yours('Apfel', 0),
      yours('Bio Apfel', 0),
      yours('Saft Apfel', 1, '2026-11-05'),
      yours('Apfelsaft trüb', 2, '2026-11-01'),
    ]
    expect(findFoods(foods, 'apfel').map((f) => f.name)).toEqual(['Apfelsaft trüb', 'Saft Apfel', 'Apfel', 'Apfelstrudel mit Vanille', 'Bio Apfel'])
  })

  test('combos: by their name or a food in them; favourites, most used, most recent, then by name', () => {
    const combo = (name: string, foods: string[], favourite = false, uses = 0, lastUsed: string | null = null) => ({
      name,
      favourite,
      uses,
      lastUsed,
      items: foods.map((n) => ({ food: { name: n } })),
    })
    const combos = [
      combo('Zz', ['Skyr']),
      combo('Abend', ['Brot', 'Käse'], false, 3, '2026-11-01'),
      combo('Frühstück', ['Skyr', 'Müsli'], true),
      combo('Brotzeit', ['Brot'], false, 3, '2026-11-05'),
      combo('B', []),
    ]
    expect(findCombos(combos, '').map((c) => c.name)).toEqual(['Frühstück', 'Brotzeit', 'Abend', 'B', 'Zz'])
    expect(findCombos(combos, 'skyr').map((c) => c.name)).toEqual(['Frühstück', 'Zz'])
    expect(findCombos(combos, 'kase brot').map((c) => c.name)).toEqual(['Abend'])
    expect(findCombos(combos, 'fruehstueck').map((c) => c.name)).toEqual(['Frühstück'])
    // By name as SQLite compares text: upper case before lower case.
    expect(findCombos([combo('b', []), combo('B', []), combo('a', []), combo('A', [])], '').map((c) => c.name)).toEqual(['A', 'B', 'a', 'b'])
  })
})
