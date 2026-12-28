// The families of library exercises, each from easy to hard (that their ids are the library's is the type checker's).
import { starterExercises } from '../starter/exercises.ts'
import { libraryMatch } from '../starter/match.ts'
import { families, variationsOf } from './families.ts'

test('the next easier and harder variation: none at the ends of a family, nor without one', () => {
  expect(variationsOf('pull-up')).toEqual({ easier: 'negative-pull-up', harder: 'weighted-pull-up' })
  expect(variationsOf('push-up')).toEqual({ easier: 'knee-push-up', harder: 'decline-push-up' })
  expect(variationsOf('box-pistol')).toEqual({ easier: undefined, harder: 'pistol-squat' })
  expect(variationsOf('pistol-squat')).toEqual({ easier: 'box-pistol', harder: undefined })
  expect(variationsOf('single-leg-sliding-leg-curl')).toEqual({ easier: 'sliding-leg-curl', harder: 'negative-nordic-curl' })
  expect(variationsOf('negative-handstand-push-up')).toEqual({ easier: 'elevated-pike-push-up', harder: 'handstand-push-up' })
  expect(variationsOf('max-hang')).toEqual({})
  expect(variationsOf('narrow-push-up')).toEqual({}) // (for the triceps, the other push-ups for the chest)
  expect(variationsOf('side-plank')).toEqual({}) // (the Copenhagen plank is for the groin, with a risk of its own)
  expect(variationsOf('not-in-this-version')).toEqual({})
})

test('an exercise is in one family at most, and a family has two or more', () => {
  const ids = families.flat()
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
  expect(families.filter((family) => family.length < 2)).toEqual([])
})

test('the easier variation a set ends with is never a harder one of the family', () => {
  const pairs = starterExercises.flatMap(({ id, easier }) => {
    const easierId = easier && libraryMatch(easier)
    const family = families.find((ids: string[]) => ids.includes(id)) as string[] | undefined
    return easierId && family?.includes(easierId) ? [{ id, easierId, below: family.indexOf(easierId) < family.indexOf(id) }] : []
  })
  expect(pairs.map(({ id }) => id)).toContain('archer-push-up') // (it ends in push-ups, two steps below)
  expect(pairs.filter(({ below }) => !below)).toEqual([])
})
