import { type SecondarySets, shareOf, weekTotals, type WeekSources } from './week.ts'

test('an exercise planned twice on a day: the sets done count against each of its entries', () => {
  const days = [{ date: '2026-11-10', exerciseId: 1, planned: [3, 2], setsDone: 2, skipped: false }]
  expect(weekTotals([{ id: 1, name: 'Chest' }], { exercises: [{ id: 1, groupIds: [1] }], days })).toEqual([
    { id: 1, name: 'Chest', setsDone: 2, setsPlanned: 1 },
  ])
})

test('one swapped in is planned the sets the skipped one had still to do', () => {
  const chest = [{ id: 1, name: 'Chest' }]
  const exercises = [1, 2].map((id) => ({ id, groupIds: [1] }))
  const day = { date: '2026-11-10', exerciseId: 1, planned: [4], setsDone: 1, skipped: true }
  const instead = { ...day, exerciseId: 2, planned: [], setsDone: 0, skipped: false, insteadOf: 1 }
  const [bench, pushUps] = [day, instead]
  const count = (...days: (typeof instead | typeof day)[]) =>
    weekTotals(chest, { exercises, days }).map(({ setsDone, setsPlanned }) => [setsDone, setsPlanned])[0]
  expect(count(bench, pushUps)).toEqual([1, 3])
  expect(count(bench, { ...pushUps, setsDone: 2 })).toEqual([3, 1])
  expect(count({ ...bench, skipped: false }, pushUps)).toEqual([1, 3]) // to do again: its own three, none for the other
  expect(count(bench, { ...pushUps, date: '2026-11-11' })).toEqual([1, 0]) // another day's
})

test('what a set counts for a group: all of it, half for a secondary one when these count half, nothing for another', () => {
  const dips = { groupIds: [1, 2], secondaryGroupIds: [2] }
  const shares = (counting?: SecondarySets) => [1, 2, 3].map((groupId) => shareOf(dips, groupId, counting))
  expect(shares('half')).toEqual([1, 0.5, 0])
  expect(shares('full')).toEqual([1, 1, 0])
  expect(shares()).toEqual([1, 1, 0])
  expect(shareOf({ groupIds: [1, 2] }, 2, 'half')).toBe(1) // from before there were secondary groups
})

describe('the worked example: 4 sets each of narrow push-ups (triceps), dips, pike push-ups and military press (triceps help)', () => {
  const groups = [
    { id: 1, name: 'Chest' },
    { id: 2, name: 'Shoulders' },
    { id: 3, name: 'Triceps' },
  ]
  const exercises = [
    { id: 1, groupIds: [1, 3], secondaryGroupIds: [1] }, // narrow push-ups
    { id: 2, groupIds: [1, 3], secondaryGroupIds: [3] }, // dips
    { id: 3, groupIds: [2, 3], secondaryGroupIds: [3] }, // pike push-ups
    { id: 4, groupIds: [2, 3], secondaryGroupIds: [3] }, // military press
  ]
  const done: WeekSources['days'] = exercises.map(({ id }) => ({ date: '2026-11-10', exerciseId: id, planned: [], setsDone: 4, skipped: false }))
  const triceps = (sources: WeekSources) => weekTotals(groups, sources)[2]

  test('triceps: 16 sets with secondary ones counted fully, 4 + 2 + 2 + 2 = 10 with half', () => {
    expect(weekTotals(groups, { exercises, days: done }).map((group) => group.setsDone)).toEqual([8, 8, 16])
    expect(weekTotals(groups, { exercises, counting: 'full', days: done }).map((group) => group.setsDone)).toEqual([8, 8, 16])
    expect(weekTotals(groups, { exercises, counting: 'half', days: done }).map((group) => group.setsDone)).toEqual([6, 8, 10])
  })

  test('those still planned count the same: 3 of 4 dips to go are 1.5 for the triceps', () => {
    const days = done.map((day) => (day.exerciseId === 2 ? { ...day, planned: [4], setsDone: 1 } : day))
    expect(triceps({ exercises, counting: 'half', days })).toEqual({ id: 3, name: 'Triceps', setsDone: 8.5, setsPlanned: 1.5 })
    expect(triceps({ exercises, counting: 'full', days })).toEqual({ id: 3, name: 'Triceps', setsDone: 13, setsPlanned: 3 })
  })
})
