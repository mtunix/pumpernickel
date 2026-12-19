import { suggestedSlot, timingHints } from './supplement-hints.ts'

test('no hints for creatine and zinc at breakfast, omega-3, D3 and calcium at lunch, magnesium before bed', () => {
  expect(
    timingHints([
      { name: 'Creatine', slot: 'breakfast' },
      { name: 'Zinc', slot: 'breakfast' },
      { name: 'Omega-3', slot: 'lunch' },
      { name: 'Vitamin D3', slot: 'lunch' },
      { name: 'Calcium', slot: 'lunch' },
      { name: 'Magnesium', slot: 'bed' },
    ]),
  ).toEqual([])
})

test('minerals that compete at the same time are named in pairs; any time is no time', () => {
  expect(
    timingHints([
      { name: 'Zinc', slot: 'lunch' },
      { name: 'Omega-3', slot: 'lunch' },
      { name: 'Calcium', slot: 'lunch' },
    ]),
  ).toEqual([{ kind: 'apart', names: ['Zinc', 'Calcium'] }])
  expect(
    timingHints([
      { name: 'Kalzium', slot: 'dinner' },
      { name: 'Zink', slot: 'dinner' },
      { name: 'Eisen', slot: 'dinner' },
    ]),
  ).toEqual([
    { kind: 'apart', names: ['Kalzium', 'Zink'] },
    { kind: 'apart', names: ['Kalzium', 'Eisen'] },
    { kind: 'apart', names: ['Zink', 'Eisen'] },
  ])
  expect(
    timingHints([
      { name: 'Iron', slot: 'waking' },
      { name: 'Magnesium', slot: 'waking' },
    ]),
  ).toEqual([]) // they don't compete
  expect(
    timingHints([
      { name: 'Calcium', slot: 'any' },
      { name: 'Zinc', slot: 'any' },
    ]),
  ).toEqual([])
  expect(timingHints([{ name: 'Calcium', slot: 'lunch' }, { name: 'Zinc' }])).toEqual([]) // no time: any time
  expect(timingHints([{ name: 'Calcium' }, { name: 'Zinc' }])).toEqual([])
  expect(timingHints([{ name: 'Calcium Magnesium Zinc', slot: 'bed' }])).toEqual([]) // one product: taken together anyway
})

test('fat-soluble vitamins and omega-3 on waking or before bed: with a meal that has fat', () => {
  expect(
    timingHints([
      { name: 'Fischöl', slot: 'waking' },
      { name: 'Vitamin K2', slot: 'lunch' },
      { name: 'Calcium + D3', slot: 'bed' },
      { name: 'Magnesium', slot: 'bed' },
    ]),
  ).toEqual([
    { kind: 'withMeal', name: 'Fischöl' },
    { kind: 'apart', names: ['Calcium + D3', 'Magnesium'] },
    { kind: 'withMeal', name: 'Calcium + D3' },
  ])
})

test('a new supplement starts at a suggested time by its name, else any time', () => {
  expect(['Vitamin D3', 'Omega-3', 'Vitamin E', 'Kalzium', 'Calcium + D3', 'Zink', 'Eisen', 'Magnesium', 'Creatine'].map(suggestedSlot)).toEqual([
    'lunch',
    'lunch',
    'lunch',
    'dinner',
    'lunch',
    'breakfast',
    'waking',
    'bed',
    'any',
  ])
})
