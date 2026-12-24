import { climbRecords, type Climbs, climbsWithin, type GymColour, hardest, isClimbCounts, isGym, newHardest, pyramid, withClimbs } from './climbs.ts'

const yellow = { name: 'Yellow', swatch: 'yellow' }
const blue = { name: 'Blue', swatch: 'blue' }
const gym = { name: 'Boulder hall', colours: [yellow, blue] }

describe('isGym', () => {
  test('a name and 1 to 20 colours, each with a name and a swatch; two may look the same', () => {
    expect(isGym(gym)).toBe(true)
    expect(isGym({ ...gym, archived: true, colours: [{ id: 3, ...yellow, archived: true }, blue] })).toBe(true)
    expect(isGym({ ...gym, colours: [blue, { name: 'Dark blue', swatch: 'blue' }] })).toBe(true)
    // An archived colour's name is free again; of those in use each has its own.
    expect(isGym({ ...gym, colours: [{ id: 3, ...blue, archived: true }, { id: 4, ...blue, archived: true }, blue] })).toBe(true)
    expect(isGym({ ...gym, colours: Array.from({ length: 20 }, (_, i) => ({ name: `Colour ${i}`, swatch: 'white' })) })).toBe(true)
  })

  test.each([
    ['nothing', null],
    ['no name', { ...gym, name: ' ' }],
    ['a name of 41 characters', { ...gym, name: 'x'.repeat(41) }],
    ['archived as text', { ...gym, archived: 'no' }],
    ['no list of colours', { name: 'Boulder hall' }],
    ['no colour', { ...gym, colours: [] }],
    ['21 colours', { ...gym, colours: Array.from({ length: 21 }, (_, i) => ({ name: `Colour ${i}`, swatch: 'white' })) }],
    ['a colour that is none', { ...gym, colours: [yellow, null] }],
    ['a colour without a name', { ...gym, colours: [{ name: '', swatch: 'red' }] }],
    ['a swatch that is none', { ...gym, colours: [{ name: 'Beige', swatch: 'beige' }] }],
    ['a colour archived as a number', { ...gym, colours: [{ ...yellow, archived: 1 }] }],
    ['a colour id as text', { ...gym, colours: [{ ...yellow, id: '1' }] }],
    ['two colours of one name', { ...gym, colours: [yellow, { name: ' Yellow ', swatch: 'orange' }] }],
    [
      'one colour twice',
      {
        ...gym,
        colours: [
          { id: 1, ...yellow },
          { id: 1, ...blue },
        ],
      },
    ],
  ])('%s is no gym', (_, value) => {
    expect(isGym(value)).toBe(false)
  })
})

const colour = (id: number, name: string): GymColour => ({ id, name, swatch: 'white', archived: false })
// Easiest first: the ids don't tell the order.
const hall = { colours: [colour(4, 'Yellow'), colour(2, 'Green'), colour(3, 'Blue'), colour(1, 'Red')] }
const row = (colourId: number, flashes: number, sends = 0, tries = 0): Climbs => ({ colourId, flashes, sends, tries })

describe('isClimbCounts', () => {
  test('three whole numbers from 0 to 99, all of them there', () => {
    expect(isClimbCounts({ flashes: 0, sends: 99, tries: 3 })).toBe(true)
    for (const counts of [
      null,
      {},
      { flashes: 1, sends: 1 },
      { flashes: -1, sends: 0, tries: 0 },
      { flashes: 100, sends: 0, tries: 0 },
      { flashes: 1.5, sends: 0, tries: 0 },
      { flashes: '1', sends: 0, tries: 0 },
    ])
      expect(isClimbCounts(counts), JSON.stringify(counts)).toBe(false)
  })
})

describe('withClimbs', () => {
  test('the first boulder logs the session as one set; a session logged keeps its sets', () => {
    expect(withClimbs({ setsDone: 0, climbs: [] }, row(2, 0, 0, 1))).toEqual({ setsDone: 1, climbs: [row(2, 0, 0, 1)] })
    expect(withClimbs({ setsDone: 2, climbs: [] }, row(2, 1))).toEqual({ setsDone: 2, climbs: [row(2, 1)] })
  })

  test("a colour's row replaces the one before (the same twice changes nothing), rows by colour id", () => {
    const session = { setsDone: 1, climbs: [row(1, 1), row(3, 2, 1)] }
    const after = { setsDone: 1, climbs: [row(1, 1), row(2, 0, 1), row(3, 2, 1)] }
    expect(withClimbs(session, row(2, 0, 1))).toEqual(after)
    expect(withClimbs(after, row(2, 0, 1))).toEqual(after)
    expect(withClimbs(after, row(3, 2, 2, 4))).toEqual({ setsDone: 1, climbs: [row(1, 1), row(2, 0, 1), row(3, 2, 2, 4)] })
  })

  test('a row of nothing goes; it neither logs a session nor takes one back', () => {
    expect(withClimbs({ setsDone: 1, climbs: [row(2, 1)] }, row(2, 0))).toEqual({ setsDone: 1, climbs: [] })
    expect(withClimbs({ setsDone: 0, climbs: [] }, row(2, 0))).toEqual({ setsDone: 0, climbs: [] })
  })
})

test('climbsWithin: a session taken back loses its boulders, one with fewer sets keeps them', () => {
  expect(climbsWithin([row(1, 1)], 0)).toEqual([])
  expect(climbsWithin([row(1, 1)], 1)).toEqual([row(1, 1)])
})

describe('the hardest colour', () => {
  test("goes by the gym's order, flashed or topped at all; a try is no top, another gym's colour doesn't count", () => {
    const climbs = [row(1, 0, 0, 3), row(2, 2), row(3, 0, 1), row(4, 5), row(9, 1)]
    expect(hardest(climbs, hall)?.name).toBe('Blue')
    expect(hardest(climbs, hall, 'flashed')?.name).toBe('Green')
    expect(hardest([row(1, 0, 0, 3), row(9, 1)], hall)).toBeUndefined()
  })

  test('new when harder than the hardest before in the gym; not the same again, not easier, and not where nothing was topped before', () => {
    expect(newHardest([row(3, 0, 1)], hall, 2)?.name).toBe('Blue')
    expect(newHardest([row(3, 1)], hall, 3)).toBeUndefined()
    expect(newHardest([row(4, 1)], hall, 3)).toBeUndefined()
    expect(newHardest([row(1, 0, 0, 9)], hall, 3)).toBeUndefined()
    expect(newHardest([row(3, 1)], hall, undefined)).toBeUndefined()
  })
})

describe('over time', () => {
  // Yellow 4, Green 2, Blue 3, Red 1 (archived), easiest first; colour 9 is another gym's.
  const gym = { colours: [colour(4, 'Yellow'), colour(2, 'Green'), colour(3, 'Blue'), { ...colour(1, 'Red'), archived: true }] }
  const on = (date: string, climbs: Climbs) => ({ date, exerciseId: 1, ...climbs })
  const log = [
    on('2026-11-01', row(2, 0, 1)),
    on('2026-11-08', row(4, 5, 1, 2)),
    on('2026-11-08', row(2, 1, 2)),
    on('2026-11-08', row(3, 0, 0, 4)),
    on('2026-11-15', row(4, 3)),
    on('2026-11-15', row(3, 0, 1, 1)),
    on('2026-11-22', row(3, 0, 2)),
    on('2026-11-22', row(2, 2)),
    on('2026-11-22', row(9, 7)),
  ]

  test('the pyramid adds up what was topped per colour from a date on, hardest first', () => {
    const steps = (from: string) => pyramid(log, gym, from).map((step) => [step.colour.name, step.topped, step.flashes])
    expect(steps('2026-11-08')).toEqual([
      ['Blue', 3, 0],
      ['Green', 5, 3],
      ['Yellow', 9, 8],
    ])
    expect(steps('2026-11-22')).toEqual([
      ['Blue', 2, 0],
      ['Green', 2, 2],
      ['Yellow', 0, 0],
    ])
    expect(pyramid([on('2026-11-08', row(1, 1))], gym, '2026-11-08')[0]).toMatchObject({ colour: { name: 'Red' }, topped: 1 })
  })

  test('the records of a gym: its hardest flash and its hardest top, each with the first date', () => {
    expect(climbRecords(log, gym)).toEqual({
      flash: { colour: gym.colours[1], date: '2026-11-08' },
      send: { colour: gym.colours[2], date: '2026-11-15' },
    })
    expect(climbRecords([on('2026-11-08', row(3, 0, 0, 4))], gym)).toEqual({})
  })
})
