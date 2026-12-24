import { weekTotals } from './week.ts'

test('an exercise planned twice on a day: the sets done count against each of its entries', () => {
  const days = [{ date: '2026-11-10', exerciseId: 1, planned: [3, 2], setsDone: 2, skipped: false }]
  expect(weekTotals([{ id: 1, name: 'Chest' }], { exercises: [{ id: 1, groupIds: [1] }], days })).toEqual([
    { id: 1, name: 'Chest', setsDone: 2, setsPlanned: 1 },
  ])
})
