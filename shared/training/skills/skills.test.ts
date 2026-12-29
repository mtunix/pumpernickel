// The skills' data and what every skill has to keep to (that each exercise is the library's is the type checker's), and
// the lookups on it: which step comes before and after which, and how far along each is.
import { families } from '../library/families.ts'
import { starterExercises } from '../starter/exercises.ts'
import type { StarterExerciseId } from '../starter/exercises.ts'
import { buildsOn, laterThan, levelOf, levelsOf, nextOf, opens, previousOf, type SkillBranch, skillOf, stepOf, treeOf } from './graph.ts'
import { skillGroups, skills, type Need, type Skill, type SkillGroup, type Target } from './skills.ts'

const library = new Map<string, (typeof starterExercises)[number]>(starterExercises.map((exercise) => [exercise.id, exercise]))
const isHeld = (id: string) => library.get(id)?.measure === 'seconds'
const asText = ({ exercise, target: { sets, amount, lowering } }: { exercise: string; target: Target }) =>
  `${exercise} ${sets} × ${amount}${isHeld(exercise) ? ' s' : ''}${library.get(exercise)?.perSide ? ' per side' : ''}${lowering ? `, ${lowering} s down` : ''}`
const frontLever = skillOf('front-lever')!
const handstandPushUp = skillOf('handstand-push-up')!

test('the skills, with the reps or seconds their exercises count', () => {
  expect(skills.map(({ id, group, goal, straightArm = false, needs }) => [id, group, goal, straightArm, needs.map(asText)])).toEqual([
    ['nordic-curl', 'legs', 'nordic-curl', false, ['single-leg-glute-bridge 3 × 8 per side']],
    ['wall-handstand', 'push', 'chest-to-wall-handstand', false, []],
    ['handstand-push-up', 'push', 'handstand-push-up', false, ['push-up 3 × 8']],
    ['pull-up', 'pull', 'pull-up', false, []],
    ['front-lever', 'pull', 'front-lever', true, ['pull-up 1 × 8', 'inverted-row 3 × 8', 'hollow-hold 3 × 30 s']],
  ])
  expect(Object.fromEntries(skills.map(({ id, steps }) => [id, steps.map(asText)]))).toEqual({
    'nordic-curl': ['sliding-leg-curl 3 × 8', 'single-leg-sliding-leg-curl 3 × 8 per side', 'negative-nordic-curl 3 × 5', 'nordic-curl 3 × 5'],
    'wall-handstand': ['wall-walk 3 × 5', 'chest-to-wall-handstand 3 × 30 s'],
    'handstand-push-up': ['pike-push-up 3 × 8', 'elevated-pike-push-up 3 × 8', 'negative-handstand-push-up 3 × 3, 5 s down', 'handstand-push-up 3 × 5'],
    'pull-up': ['dead-hang 3 × 30 s', 'scapular-pull-up 3 × 8', 'negative-pull-up 3 × 3, 7 s down', 'band-assisted-pull-up 3 × 8', 'pull-up 3 × 8'],
    'front-lever': [
      'tuck-front-lever 3 × 15 s',
      'advanced-tuck-front-lever 3 × 12 s',
      'one-leg-front-lever 3 × 10 s per side',
      'straddle-front-lever 3 × 10 s',
      'front-lever 1 × 5 s',
    ],
  })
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
  expect([frontLever, handstandPushUp].map(levelsOf)).toEqual([4, 4])
})

test('a skill by its id, and the skill and step an exercise is', () => {
  expect(skillOf('wall-handstand')?.goal).toBe('chest-to-wall-handstand')
  expect(skillOf('no-such-skill')).toBeUndefined()
  expect(stepOf('elevated-pike-push-up')).toEqual({ skill: handstandPushUp, step: handstandPushUp.steps[1] })
  expect(stepOf('hollow-hold')).toBeUndefined() // only a need
})

describe('the tree', () => {
  /** A made-up skill of one step, its goal, called as the skill; needs: the goals (or other exercises) it asks for. */
  const made = (id: string, group: SkillGroup, needs: string[] = [], ofStep: string[] = []): Skill => {
    const asked = (ids: string[]) => ids.map((exercise) => ({ exercise: exercise as StarterExerciseId, target: { sets: 3, amount: 5 } }))
    const goal = id as StarterExerciseId
    return { id, group, goal, needs: asked(needs), steps: [{ exercise: goal, target: { sets: 3, amount: 5 }, needs: asked(ofStep) }] }
  }
  const ids = (list: readonly Skill[]) => list.map(({ id }) => id)
  const all = [
    made('dragon', 'legs', ['pistol', 'squat', 'shrimp']), // (listed before what it builds on)
    made('pistol', 'legs', ['squat']),
    made('shrimp', 'legs'),
    made('press', 'push'),
    made('stand', 'push', [], ['press']),
    made('up', 'pull'),
    made('over', 'pull', ['press', 'up', 'press']),
    made('flag', 'core', ['up', 'press']),
    made('up twice', 'pull', ['over', 'up']),
  ]
  const [dragon, pistol, , press, , up, over, flag] = all

  test('a skill builds on those whose goal it needs, for itself or for a step, and these open it', () => {
    expect(ids(buildsOn(dragon, all))).toEqual(['pistol', 'shrimp']) // the squat is no goal
    expect(ids(buildsOn(pistol, all))).toEqual([])
    expect(ids(buildsOn(over, all))).toEqual(['press', 'up']) // each once
    expect(ids(opens(press, all))).toEqual(['stand', 'over', 'flag'])
    expect(ids(opens(up, all))).toEqual(['over', 'flag', 'up twice'])
    expect(opens(flag, all)).toEqual([])
    // What is only a step of another skill is no edge.
    expect(ids(buildsOn(frontLever))).toEqual(['pull-up'])
    expect(ids(buildsOn(handstandPushUp))).toContain('wall-handstand')
    expect(ids(opens(skillOf('wall-handstand')!))).toContain('handstand-push-up')
  })

  test('in its group each stands under the first of that group it builds on', () => {
    const names = (branches: SkillBranch[]): unknown[] => branches.map(({ skill, branches }) => (branches.length ? [skill.id, names(branches)] : skill.id))
    expect(names(treeOf('legs', all))).toEqual([['pistol', ['dragon']], 'shrimp'])
    expect(names(treeOf('push', all))).toEqual([['press', ['stand']]])
    expect(names(treeOf('pull', all))).toEqual([['up', [['over', ['up twice']]]]]) // the press is of another group
    expect(names(treeOf('core', all))).toEqual(['flag'])
  })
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

  test('stands in the tree of its group once', () => {
    const inTree = (branches: SkillBranch[]): Skill[] => branches.flatMap(({ skill, branches }) => [skill, ...inTree(branches)])
    const standing = skillGroups.flatMap((group) => inTree(treeOf(group)).map((skill) => `${group} ${skill.id}`))
    expect(standing.sort()).toEqual(skills.map(({ group, id }) => `${group} ${id}`).sort())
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
