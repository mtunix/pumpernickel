// Which exercises can stand in for another (swaps.ts). The holiday of the first tests has bands, a pull-up bar and a
// 20 mm edge (a hangboard).
import { starterExercises } from './starter/exercises.ts'
import { type Equipment } from './starter/equipment.ts'
import { localStarter } from './starter/localized.ts'
import { type SwapExercise, swapsFor } from './swaps.ts'

const holiday: Equipment[] = ['bands', 'pull-up-bar', 'hangboard']
const groups = [
  { id: 1, name: 'Shoulders' },
  { id: 2, name: 'Triceps' },
  { id: 3, name: 'Hamstrings' },
  { id: 4, name: 'Glutes' },
  { id: 5, name: 'Neck' }, // not a standard one
]
let ids = 0
const yours = (name: string, groupIds: number[], more: Partial<SwapExercise> = {}): SwapExercise => ({ id: ++ids, name, groupIds, archived: false, ...more })
const press = yours('Military press', [1, 2], { secondaryGroupIds: [2], libraryId: 'overhead-press', equipment: ['barbell'] })
const singleLeg = yours('Single-leg Romanian deadlift', [3, 4], { secondaryGroupIds: [4], libraryId: 'single-leg-romanian-deadlift', equipment: ['dumbbells'] })

const swaps = (exercise: SwapExercise, own: SwapExercise[] = [], more: Partial<Parameters<typeof swapsFor>[1]> = {}) =>
  swapsFor(exercise, { own: [exercise, ...own], groups, library: localStarter().exercises, have: holiday, onDay: [exercise.id], ...more })
const names = (...given: Parameters<typeof swaps>) => swaps(...given).map(({ name }) => name)

describe('a holiday with bands, a pull-up bar and a 20 mm edge', () => {
  const pike = yours('Pike push-ups', [1, 2], { secondaryGroupIds: [2], libraryId: 'pike-push-up', equipment: [] })
  const nordic = yours('Nordic curls, negative', [3], { libraryId: 'negative-nordic-curl', equipment: [] })

  test('military press → pike push-ups, among the first three: yours, or the library’s', () => {
    expect(names(press, [pike, nordic])).toEqual(expect.arrayContaining(['Pike push-ups']))
    expect(names(press, [pike, nordic]).slice(0, 3)).toContain('Pike push-ups')
    expect(names(press).slice(0, 3)).toContain('Pike push-up')
  })

  test('single-leg Romanian deadlift → Nordic curl negatives, among the first three: yours, or the library’s', () => {
    expect(names(singleLeg, [pike, nordic]).slice(0, 3)).toContain('Nordic curls, negative')
    expect(swaps(singleLeg).slice(0, 3)).toContainEqual(expect.objectContaining({ libraryId: 'negative-nordic-curl' }))
  })
})

describe('one of yours without a link that doesn’t say what it needs', () => {
  test('needs what the library one of its name does, which it hides: among the first three, not last', () => {
    const pike = yours('Pike push-ups', [1, 2])
    const nordic = yours('Nordic curls, negative', [3])
    const other = yours('Shoulder thing', [1])
    const instead = swaps(press, [pike, nordic, other])
    expect(instead.slice(0, 3)).toContainEqual({ id: pike.id, name: 'Pike push-ups', needs: [] })
    expect(instead.map(({ libraryId }) => libraryId)).not.toContain('pike-push-up')
    expect(names(singleLeg, [pike, nordic]).slice(0, 3)).toContain('Nordic curls, negative')
  })

  test('is left out where that isn’t there, but offered when it says that it needs none', () => {
    const band = yours('Band overhead presses', [1])
    expect(names(press, [band], { library: [], have: [] })).toEqual([])
    expect(names(press, [{ ...band, equipment: [] }], { library: [], have: [] })).toEqual(['Band overhead presses'])
  })
})

describe('who is a candidate', () => {
  test('shares a main muscle: one that only helps, on either side, is not enough', () => {
    const helps = yours('Bench dips', [1, 2], { secondaryGroupIds: [1], equipment: [] })
    expect(names(press, [helps], { library: [] })).toEqual([])
    expect(names(press, [{ ...helps, secondaryGroupIds: [2] }], { library: [] })).toEqual(['Bench dips'])
  })

  test('needs only what is there; everything (null) is everything', () => {
    const machine = yours('Shoulder machine', [1], { equipment: ['machine'] })
    expect(names(press, [machine], { library: [] })).toEqual([])
    expect(names(press, [machine], { library: [], have: null })).toEqual(['Shoulder machine'])
  })

  test('not archived, not on the day already; the library’s of it then neither', () => {
    const put = yours('My pikes', [1], { libraryId: 'pike-push-up', archived: true })
    expect(names(press, [put])).not.toContain('Pike push-up')
    const today = yours('Band press', [1], { equipment: ['bands'] })
    expect(names(press, [today], { library: [], onDay: [press.id, today.id] })).toEqual([])
  })

  test('a muscle group of your own counts as itself, a standard one in any language', () => {
    const germans = [
      { id: 1, name: 'Schultern' },
      { id: 5, name: 'Neck' },
      { id: 6, name: 'Shoulders' },
    ]
    const bridge = yours('Neck bridge', [5], { equipment: [] })
    expect(names(bridge, [yours('Neck curl', [5], { equipment: [] })], { groups: germans })).toEqual(['Neck curl'])
    expect(names(yours('Raises', [6]), [yours('Heben', [1], { equipment: [] })], { groups: germans, library: [] })).toEqual(['Heben'])
  })

  test('linked before helping muscles were told apart: those the library says only help don’t count', () => {
    const extension = yours('Triceps extensions', [2], { equipment: [] })
    expect(names({ ...press, secondaryGroupIds: [] }, [extension], { library: [] })).toEqual([])
    expect(names(yours('Dips', [], { libraryId: 'dip' }), [], { have: [] })).toContain('Push-up') // no groups: the library's
  })
})

describe('the best first', () => {
  test('one that doesn’t say what it needs comes last, and says so', () => {
    const unsaid = yours('Shoulder thing', [1])
    const found = swaps(press, [unsaid])
    expect(found.at(-1)).toEqual({ id: unsaid.id, name: 'Shoulder thing', needs: null })
    expect(found.filter(({ needs }) => !needs)).toHaveLength(1)
  })

  test('the same family (nearest first, the easier of two first), then the same pattern, then more muscles shared', () => {
    const push = yours('Push-ups', [], { libraryId: 'push-up' })
    const families = [['knee-push-up', 'push-up', 'decline-push-up', 'band-push-up']]
    const order = swaps(push, [], { families }).map(({ libraryId }) => libraryId)
    expect(order.slice(0, 3)).toEqual(['knee-push-up', 'decline-push-up', 'band-push-up'])
    const deadlift = yours('Deadlift', [3, 4], { libraryId: 'deadlift' })
    const raise = yours('Any', [3, 4], { equipment: [] })
    const same = yours('Swing', [4], { libraryId: 'kettlebell-swing', equipment: [] })
    const half = yours('Another', [3], { equipment: [] })
    expect(names(deadlift, [half, raise, same], { library: [] })).toEqual(['Swing', 'Any', 'Another'])
  })

  test('the first choice is the easiest of its family’s equals; further down the names decide', () => {
    const families = [['sliding-leg-curl', 'single-leg-sliding-leg-curl', 'negative-nordic-curl', 'nordic-curl']]
    const found = (have: Equipment[]) => swaps(singleLeg, [], { have, families }).map(({ libraryId }) => libraryId)
    expect(found([])).toEqual(['sliding-leg-curl', 'negative-nordic-curl', 'single-leg-sliding-leg-curl'])
    expect(found(holiday)).toEqual(['band-romanian-deadlift', 'band-leg-curl', 'negative-nordic-curl', 'single-leg-sliding-leg-curl', 'sliding-leg-curl'])
  })

  test('among equals yours before the library’s, the library’s common ones first, then by name', () => {
    const band = yours('Z press', [1, 2], { secondaryGroupIds: [2], libraryId: 'band-overhead-press', equipment: ['bands'] })
    expect(names(press, [band]).slice(0, 3)).toEqual(['Z press', 'Pike push-up', 'Elevated pike push-up'])
  })
})

describe('among equals that are steps of a skill', () => {
  /** What stands in for a step, out of these, in order; families: none, so only the skills tell them apart. */
  const order = (id: string, ...of: string[]) =>
    swaps(yours(id, [], { libraryId: id }), [], { have: null, families: [] }).flatMap(({ libraryId }) => (of.includes(libraryId!) ? libraryId : []))

  test('its own skill’s easier ones first, the nearest of them before the rest', () => {
    const levers = ['tuck-front-lever', 'advanced-tuck-front-lever', 'one-leg-front-lever', 'straddle-front-lever']
    expect(order('front-lever', ...levers)).toEqual(['one-leg-front-lever', 'straddle-front-lever', 'advanced-tuck-front-lever', 'tuck-front-lever'])
    // Those further on last, again the nearest first; one beside it is not further on.
    expect(order('one-leg-front-lever', ...levers, 'front-lever')).toEqual([
      'straddle-front-lever',
      'advanced-tuck-front-lever',
      'tuck-front-lever',
      'front-lever',
    ])
    expect(order('tuck-front-lever', ...levers, 'front-lever')).toEqual([
      'advanced-tuck-front-lever',
      'one-leg-front-lever',
      'straddle-front-lever',
      'front-lever',
    ])
  })

  test('the skills that build on it last: a wall handstand is not swapped for a free one first', () => {
    const [walk, free] = ['wall-walk', ['handstand-kick-up', 'handstand-toe-pull', 'freestanding-handstand']]
    expect(order('chest-to-wall-handstand', walk, ...free)).toEqual([walk, ...free])
    expect(order('wall-walk', 'chest-to-wall-handstand', ...free)).toEqual(['chest-to-wall-handstand', ...free])
    // However many skills further on, and one that builds on none of it before them.
    expect(order('chest-to-wall-handstand', 'handstand-push-up', 'freestanding-handstand-push-up').at(-1)).toBe('freestanding-handstand-push-up')
  })
})

describe('nobody is talked into a feat', () => {
  const library = (id: string) => ({ ...yours(id, []), libraryId: id })
  const demanding = new Set(starterExercises.filter((exercise) => exercise.demanding).map(({ id }) => id))

  test('no demanding one of the library is offered for another that isn’t, not even with everything there', () => {
    for (const { id } of starterExercises.filter(({ id }) => !demanding.has(id)))
      for (const swap of swaps(library(id), [], { have: null })) expect(demanding.has(swap.libraryId!), `${id} → ${swap.libraryId}`).toBe(false)
  })

  test('one of yours is, and so is another demanding one for one', () => {
    const handstand = yours('Handstand push-ups', [1], { libraryId: 'handstand-push-up' })
    expect(names(press, [handstand])).toContain('Handstand push-ups')
    expect(swaps(library('max-hang')).map(({ libraryId }) => libraryId)).toContain('hangboard-repeater')
  })

  test('a front lever is offered for another, but not for a lock-off: that skill is one to choose', () => {
    const levers = ['tuck-front-lever', 'advanced-tuck-front-lever', 'one-leg-front-lever', 'straddle-front-lever', 'front-lever']
    const offered = (id: string) => swaps(library(id), [], { have: null }).flatMap(({ libraryId }) => (levers.includes(libraryId!) ? libraryId : []))
    expect(offered('lock-off-hold')).toEqual([])
    expect(offered('advanced-tuck-front-lever')).toEqual(expect.arrayContaining(['tuck-front-lever', 'front-lever']))
    expect(names(library('lock-off-hold'), [library('tuck-front-lever')])).toContain('tuck-front-lever')
  })
})
