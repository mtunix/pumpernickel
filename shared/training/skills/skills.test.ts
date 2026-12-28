// The skills' data and what every skill has to keep to (that each exercise is the library's is the type checker's), and
// the lookups on it: which step comes before and after which, and how far along each is.
import { families } from '../library/families.ts'
import { starterExercises } from '../starter/exercises.ts'
import { laterThan, levelOf, levelsOf, nextOf, previousOf, skillOf, stepOf } from './graph.ts'
import { skills, type Need, type Skill, type Target } from './skills.ts'

const library = new Map<string, (typeof starterExercises)[number]>(starterExercises.map((exercise) => [exercise.id, exercise]))
const isHeld = (id: string) => library.get(id)?.measure === 'seconds'
const asText = ({ exercise, target: { sets, amount, lowering } }: { exercise: string; target: Target }) =>
  `${exercise} ${sets} × ${amount}${isHeld(exercise) ? ' s' : ''}${library.get(exercise)?.perSide ? ' per side' : ''}${lowering ? `, ${lowering} s down` : ''}`
const frontLever = skillOf('front-lever')!
const handstandPushUp = skillOf('handstand-push-up')!

test('the skills, with the reps or seconds their exercises count', () => {
  expect(skills.map(({ id, goal, straightArm = false, needs }) => ({ id, goal, straightArm, needs: needs.map(asText) }))).toEqual([
    { id: 'front-lever', goal: 'front-lever', straightArm: true, needs: ['pull-up 1 × 8', 'inverted-row 3 × 8', 'hollow-hold 3 × 30 s'] },
    { id: 'handstand-push-up', goal: 'handstand-push-up', straightArm: false, needs: ['push-up 3 × 8'] },
    { id: 'wall-handstand', goal: 'chest-to-wall-handstand', straightArm: false, needs: [] },
  ])
  expect(skills.map(({ steps }) => steps.map(asText))).toEqual([
    [
      'tuck-front-lever 3 × 15 s',
      'advanced-tuck-front-lever 3 × 12 s',
      'one-leg-front-lever 3 × 10 s per side',
      'straddle-front-lever 3 × 10 s',
      'front-lever 1 × 5 s',
    ],
    ['pike-push-up 3 × 8', 'elevated-pike-push-up 3 × 8', 'negative-handstand-push-up 3 × 3, 5 s down', 'handstand-push-up 3 × 5'],
    ['wall-walk 3 × 5', 'chest-to-wall-handstand 3 × 30 s'],
  ])
  expect(handstandPushUp.steps.map(({ needs = [] }) => needs.map(asText))).toEqual([[], [], ['chest-to-wall-handstand 3 × 30 s'], []])
})

test('the way through a skill: before, after and how far along', () => {
  expect(previousOf(frontLever, 'tuck-front-lever')).toEqual([])
  expect(previousOf(frontLever, 'straddle-front-lever')).toEqual(['advanced-tuck-front-lever'])
  expect(previousOf(frontLever, 'front-lever')).toEqual(['one-leg-front-lever', 'straddle-front-lever'])
  expect(nextOf(frontLever, 'tuck-front-lever')).toEqual(['advanced-tuck-front-lever'])
  expect(nextOf(frontLever, 'advanced-tuck-front-lever')).toEqual(['one-leg-front-lever', 'straddle-front-lever'])
  expect(nextOf(frontLever, 'one-leg-front-lever')).toEqual(['front-lever']) // (the straddle is beside it, not after it)
  expect(nextOf(frontLever, 'front-lever')).toEqual([])
  expect(laterThan(frontLever, 'advanced-tuck-front-lever')).toEqual(['one-leg-front-lever', 'straddle-front-lever', 'front-lever'])
  expect(laterThan(frontLever, 'one-leg-front-lever')).toEqual(['front-lever'])
  expect(frontLever.steps.map(({ exercise }) => levelOf(frontLever, exercise))).toEqual([1, 2, 3, 3, 4])
  expect(skills.map(levelsOf)).toEqual([4, 4, 2])
})

test('a skill by its id, and the skill and step an exercise is', () => {
  expect(skillOf('wall-handstand')?.goal).toBe('chest-to-wall-handstand')
  expect(skillOf('planche')).toBeUndefined()
  expect(stepOf('elevated-pike-push-up')).toEqual({ skill: handstandPushUp, step: handstandPushUp.steps[1] })
  expect(stepOf('pull-up')).toBeUndefined() // only a need
})

describe('every skill', () => {
  const twice = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i)
  const steps = skills.flatMap((skill) => skill.steps.map((step) => ({ skill, step })))
  const needs: Need[] = skills.flatMap((skill) => [...skill.needs, ...skill.steps.flatMap((step) => step.needs ?? [])])

  test('has an id of its own, and an exercise is a step of one skill at most', () => {
    expect(twice(skills.map(({ id }) => id))).toEqual([])
    expect(twice(steps.map(({ step }) => step.exercise))).toEqual([])
  })

  test('lists each step after those it comes after, all of the same skill, one of them the first', () => {
    const at = (skill: Skill, id: string) => skill.steps.findIndex(({ exercise }) => exercise === id)
    const wrong = steps.filter(({ skill, step }) => {
      const before = previousOf(skill, step.exercise)
      const own = at(skill, step.exercise)
      return (before.length === 0) !== (own === 0) || before.some((id) => at(skill, id) < 0 || at(skill, id) >= own)
    })
    expect(wrong).toEqual([])
  })

  test('ends in its goal: every other step leads to it, and none comes after it', () => {
    const lost = steps.filter(({ skill, step }) => laterThan(skill, step.exercise).includes(skill.goal) !== (step.exercise !== skill.goal))
    expect(lost).toEqual([])
    expect(skills.map(({ goal }) => stepOf(goal)?.skill)).toEqual(skills)
  })

  test('asks for nothing that needs it first, also through another skill', () => {
    /** What an exercise is reached through: the steps before it, its needs and its skill's. */
    const through = (id: string): string[] => {
      const found = stepOf(id)
      return found ? [...previousOf(found.skill, id), ...[...(found.step.needs ?? []), ...found.skill.needs].map(({ exercise }) => exercise)] : []
    }
    const circles = (id: string, path: string[] = []): string[][] =>
      path.includes(id) ? [[...path, id]] : through(id).flatMap((to) => circles(to, [...path, id]))
    expect(steps.flatMap(({ step }) => circles(step.exercise))).toEqual([])
  })

  test('has targets of whole sets and reps or seconds, and a way down only for reps', () => {
    const all = [...steps.map(({ step }) => step), ...needs]
    const isCount = (value: number) => Number.isInteger(value) && value >= 1
    expect(all.filter(({ target }) => !isCount(target.sets) || !isCount(target.amount))).toEqual([])
    expect(all.filter(({ exercise, target }) => target.lowering !== undefined && (isHeld(exercise) || !isCount(target.lowering)))).toEqual([])
  })

  test('never has a harder exercise of a family before an easier one', () => {
    const against = steps.flatMap(({ skill, step }) => {
      const family: string[] = families.find((ids: string[]) => ids.includes(step.exercise)) ?? []
      const first = [...skill.needs, ...(step.needs ?? [])].map(({ exercise }) => exercise)
      const before = [...first, ...skill.steps.filter((other) => laterThan(skill, other.exercise).includes(step.exercise)).map(({ exercise }) => exercise)]
      return before.filter((id) => family.indexOf(id) > family.indexOf(step.exercise)).map((id) => `${id} before ${step.exercise}`)
    })
    expect(against).toEqual([])
  })
})
