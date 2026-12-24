// An exercise's muscle groups on Exercises: what a tap on one does, and the library's for one linked to it.
import { libraryMuscles, tapGroup } from './muscles.ts'

test('a tap makes a group primary, then secondary, then takes it off', () => {
  const dips = { groupIds: [1], secondaryGroupIds: [] }
  const primary = tapGroup(dips, 2)
  expect(primary).toEqual({ groupIds: [1, 2], secondaryGroupIds: [] })
  const secondary = tapGroup(primary!, 2)
  expect(secondary).toEqual({ groupIds: [1, 2], secondaryGroupIds: [2] })
  expect(tapGroup(secondary!, 2)).toEqual({ groupIds: [1], secondaryGroupIds: [] })
})

test('the only primary group stays while others help; alone, one tap takes it off', () => {
  expect(tapGroup({ groupIds: [1, 2], secondaryGroupIds: [2] }, 1)).toBeNull()
  expect(tapGroup({ groupIds: [1], secondaryGroupIds: [] }, 1)).toEqual({ groupIds: [], secondaryGroupIds: [] })
})

test('a list saved on the phone before there were secondary groups: all are primary', () => {
  expect(tapGroup({ groupIds: [1, 2] }, 1)).toEqual({ groupIds: [1, 2], secondaryGroupIds: [1] })
  // Which ones help isn't known here, so a group more or less leaves that to the server.
  expect(tapGroup({ groupIds: [1] }, 2)).toEqual({ groupIds: [1, 2] })
  expect(tapGroup({ groupIds: [1] }, 1)).toEqual({ groupIds: [] })
})

describe("the library's muscles", () => {
  // The dip: chest, with triceps and shoulders helping.
  const groups = [
    { id: 1, name: 'Chest' },
    { id: 2, name: 'Triceps' },
    { id: 3, name: 'Shoulders' },
    { id: 4, name: 'Neck' }, // one of your own
  ]

  test('for one linked to it that differs, in groups or in which help', () => {
    const library = { primary: [1], secondary: [2, 3], muscles: { groupIds: [1, 2, 3], secondaryGroupIds: [2, 3] } }
    expect(libraryMuscles({ libraryId: 'dip', groupIds: [2] }, groups)).toEqual(library)
    expect(libraryMuscles({ libraryId: 'dip', groupIds: [1, 2, 3], secondaryGroupIds: [] }, groups)).toEqual(library)
    expect(libraryMuscles({ libraryId: 'dip', groupIds: [3, 2, 1], secondaryGroupIds: [3, 2] }, groups)).toBeUndefined() // the same
    expect(libraryMuscles({ libraryId: null, groupIds: [2] }, groups)).toBeUndefined()
    expect(libraryMuscles({ libraryId: 'not-in-this-version', groupIds: [2] }, groups)).toBeUndefined()
  })

  test('your groups are known by their standard names in any language; your own stay as they are but are not the library’s, missing ones are left out', () => {
    const german = [
      { id: 1, name: 'brust' },
      { id: 2, name: 'Trizeps' },
      { id: 4, name: 'Nacken' },
    ]
    expect(libraryMuscles({ libraryId: 'dip', groupIds: [4, 2], secondaryGroupIds: [4] }, german)).toEqual({
      primary: [1],
      secondary: [2],
      muscles: { groupIds: [4, 1, 2], secondaryGroupIds: [4, 2] },
    })
  })

  test('of the same muscle in two languages one group: the one it has, else the first', () => {
    const both = [...groups, { id: 5, name: 'Brust' }, { id: 6, name: 'Trizeps' }]
    expect(libraryMuscles({ libraryId: 'dip', groupIds: [6] }, both)?.muscles).toEqual({ groupIds: [1, 6, 3], secondaryGroupIds: [6, 3] })
    expect(libraryMuscles({ libraryId: 'dip', groupIds: [5, 2, 3], secondaryGroupIds: [2, 3] }, both)).toBeUndefined() // the same
  })

  test('none while you have no group for its primary muscles', () => {
    expect(libraryMuscles({ libraryId: 'dip', groupIds: [2] }, groups.slice(1))).toBeUndefined()
  })
})
