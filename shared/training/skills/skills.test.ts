// The skills' data and what every skill has to keep to (that each exercise is the library's is the type checker's), and
// the lookups on it: which step comes before and after which, and how far along each is.
import { families } from '../library/families.ts'
import { starterExercises } from '../starter/exercises.ts'
import type { StarterExerciseId } from '../starter/exercises.ts'
import { buildsOn, laterThan, levelOf, levelsOf, nextOf, opens, previousOf, type SkillBranch, skillOf, stepOf, treeOf } from './graph.ts'
import { harderThan } from './reached.ts'
import { skillGroups, skills, type Need, type Skill, type SkillGroup, type Target } from './skills.ts'

const library = new Map<string, (typeof starterExercises)[number]>(starterExercises.map((exercise) => [exercise.id, exercise]))
const isHeld = (id: string) => library.get(id)?.measure === 'seconds'
const asText = ({ exercise, target: { sets, amount, lowering } }: { exercise: string; target: Target }) =>
  `${exercise} ${sets} × ${amount}${isHeld(exercise) ? ' s' : ''}${library.get(exercise)?.perSide ? ' per side' : ''}${lowering ? `, ${lowering} s down` : ''}`
const frontLever = skillOf('front-lever')!
const handstandPushUp = skillOf('handstand-push-up')!

test('the skills, with the reps or seconds their exercises count', () => {
  expect(skills.map(({ id, group, goal, straightArm = false, needs }) => [id, group, goal, straightArm, needs.map(asText)])).toEqual([
    ['pistol-squat', 'legs', 'pistol-squat', false, ['bodyweight-squat 1 × 20', 'bulgarian-split-squat 3 × 8 per side']],
    ['shrimp-squat', 'legs', 'shrimp-squat', false, ['bulgarian-split-squat 3 × 8 per side']],
    ['dragon-squat', 'legs', 'dragon-squat', false, ['pistol-squat 3 × 5 per side', 'shrimp-squat 3 × 5 per side']],
    ['nordic-curl', 'legs', 'nordic-curl', false, ['single-leg-glute-bridge 3 × 8 per side']],
    ['bridge', 'legs', 'bridge', false, ['glute-bridge 3 × 12']],
    ['stand-to-stand-bridge', 'legs', 'stand-to-stand-bridge', false, ['bridge 3 × 8']],
    ['push-up', 'push', 'push-up', false, []],
    ['one-arm-push-up', 'push', 'one-arm-push-up', false, ['push-up 3 × 8']],
    ['rto-push-up', 'push', 'rto-push-up', false, ['push-up 3 × 8']],
    ['wall-handstand', 'push', 'chest-to-wall-handstand', false, []],
    ['handstand-push-up', 'push', 'handstand-push-up', false, ['push-up 3 × 8']],
    ['freestanding-handstand', 'push', 'freestanding-handstand', false, ['chest-to-wall-handstand 3 × 30 s']],
    ['freestanding-handstand-push-up', 'push', 'freestanding-handstand-push-up', false, ['handstand-push-up 3 × 5', 'freestanding-handstand 3 × 30 s']],
    ['dip', 'push', 'dip', false, []],
    ['ring-dip', 'push', 'ring-dip', false, ['dip 3 × 8']],
    ['planche', 'push', 'planche', true, ['push-up 1 × 20']],
    ['pull-up', 'pull', 'pull-up', false, []],
    ['one-arm-pull-up', 'pull', 'one-arm-pull-up', false, ['pull-up 1 × 12']],
    ['muscle-up', 'pull', 'bar-muscle-up', false, ['pull-up 1 × 10', 'dip 1 × 10']],
    ['ring-muscle-up', 'pull', 'ring-muscle-up', false, ['pull-up 1 × 10', 'ring-dip 3 × 8']],
    ['front-lever', 'pull', 'front-lever', true, ['pull-up 1 × 8', 'inverted-row 3 × 8', 'hollow-hold 3 × 30 s']],
    ['back-lever', 'pull', 'back-lever', true, ['pull-up 1 × 5']],
    ['one-arm-row', 'pull', 'one-arm-row', false, []],
    ['l-sit', 'core', 'l-sit', false, ['support-hold 3 × 15 s']],
    ['v-sit', 'core', 'v-sit', false, ['l-sit 3 × 15 s']],
    ['toes-to-bar', 'core', 'toes-to-bar', false, []],
    ['dragon-flag', 'core', 'dragon-flag', false, ['lying-leg-raise 1 × 15']],
    ['standing-ab-wheel-rollout', 'core', 'standing-ab-wheel-rollout', false, ['plank 3 × 30 s', 'hollow-hold 3 × 30 s']],
    ['human-flag', 'core', 'human-flag', true, ['pull-up 1 × 8', 'pike-push-up 1 × 10']],
  ])
  expect(Object.fromEntries(skills.map(({ id, steps }) => [id, steps.map(asText)]))).toEqual({
    'pistol-squat': ['assisted-pistol-squat 3 × 5 per side', 'box-pistol 3 × 5 per side', 'pistol-squat 3 × 5 per side'],
    'shrimp-squat': ['beginner-shrimp-squat 3 × 8 per side', 'intermediate-shrimp-squat 3 × 8 per side', 'shrimp-squat 3 × 8 per side'],
    'dragon-squat': ['assisted-dragon-squat 3 × 5 per side', 'elevated-dragon-squat 3 × 5 per side', 'dragon-squat 3 × 3 per side'],
    'nordic-curl': ['sliding-leg-curl 3 × 8', 'single-leg-sliding-leg-curl 3 × 8 per side', 'negative-nordic-curl 3 × 5', 'nordic-curl 3 × 5'],
    bridge: ['straight-bridge 3 × 12', 'incline-bridge 3 × 12', 'bridge 3 × 8'],
    'stand-to-stand-bridge': ['wall-walk-bridge 3 × 5', 'stand-to-stand-bridge 3 × 3'],
    'push-up': ['wall-push-up 3 × 8', 'incline-push-up 3 × 8', 'knee-push-up 3 × 8', 'push-up 3 × 8'],
    'one-arm-push-up': ['narrow-push-up 3 × 8', 'archer-push-up 3 × 8 per side', 'incline-one-arm-push-up 3 × 8 per side', 'one-arm-push-up 3 × 5 per side'],
    'rto-push-up': ['ring-push-up 3 × 8', 'rto-push-up 3 × 8'],
    'wall-handstand': ['wall-walk 3 × 5', 'chest-to-wall-handstand 3 × 30 s'],
    'handstand-push-up': ['pike-push-up 3 × 8', 'elevated-pike-push-up 3 × 8', 'negative-handstand-push-up 3 × 3, 5 s down', 'handstand-push-up 3 × 5'],
    'freestanding-handstand': ['handstand-kick-up 1 × 5', 'handstand-toe-pull 3 × 5', 'freestanding-handstand 3 × 10 s'],
    'freestanding-handstand-push-up': ['deep-handstand-push-up 3 × 5', 'freestanding-handstand-push-up 3 × 3'],
    dip: ['support-hold 3 × 30 s', 'negative-dip 3 × 3, 7 s down', 'dip 3 × 8'],
    'ring-dip': ['ring-support-hold 3 × 30 s', 'rto-support-hold 3 × 15 s', 'ring-dip 3 × 8'],
    planche: [
      'planche-lean 3 × 30 s',
      'frog-stand 3 × 20 s',
      'tuck-planche 3 × 15 s',
      'advanced-tuck-planche 3 × 10 s',
      'straddle-planche 3 × 6 s',
      'planche 1 × 5 s',
    ],
    'pull-up': ['dead-hang 3 × 30 s', 'scapular-pull-up 3 × 8', 'negative-pull-up 3 × 3, 7 s down', 'band-assisted-pull-up 3 × 8', 'pull-up 3 × 8'],
    'one-arm-pull-up': [
      'archer-pull-up 3 × 5 per side',
      'assisted-one-arm-pull-up 3 × 3 per side',
      'negative-one-arm-pull-up 3 × 3 per side, 7 s down',
      'one-arm-pull-up 1 × 1 per side',
    ],
    'muscle-up': ['chest-to-bar-pull-up 3 × 5', 'negative-muscle-up 3 × 3, 5 s down', 'bar-muscle-up 1 × 1'],
    'ring-muscle-up': ['false-grip-pull-up 3 × 5', 'ring-muscle-up 1 × 1'],
    'front-lever': [
      'tuck-front-lever 3 × 15 s',
      'advanced-tuck-front-lever 3 × 12 s',
      'one-leg-front-lever 3 × 10 s per side',
      'straddle-front-lever 3 × 10 s',
      'front-lever 1 × 5 s',
    ],
    'back-lever': [
      'german-hang 3 × 30 s',
      'skin-the-cat 3 × 3',
      'tuck-back-lever 3 × 15 s',
      'advanced-tuck-back-lever 3 × 10 s',
      'straddle-back-lever 3 × 8 s',
      'back-lever 1 × 5 s',
    ],
    'one-arm-row': ['inverted-row 3 × 8', 'elevated-row 3 × 8', 'archer-row 3 × 8 per side', 'one-arm-row 3 × 5 per side'],
    'l-sit': ['foot-supported-l-sit 3 × 20 s', 'tuck-l-sit 3 × 20 s', 'one-leg-l-sit 3 × 10 s per side', 'l-sit 3 × 15 s'],
    'v-sit': ['straddle-l-sit 3 × 10 s', 'v-sit 3 × 5 s'],
    'toes-to-bar': ['reverse-crunch 3 × 8', 'lying-leg-raise 3 × 8', 'hanging-knee-raise 3 × 8', 'hanging-leg-raise 3 × 8', 'toes-to-bar 3 × 8'],
    'dragon-flag': ['tuck-dragon-flag 3 × 8', 'one-leg-dragon-flag 3 × 5 per side', 'negative-dragon-flag 3 × 5, 5 s down', 'dragon-flag 3 × 5'],
    'standing-ab-wheel-rollout': ['ab-wheel-rollout 3 × 8', 'standing-ab-wheel-rollout 3 × 5'],
    'human-flag': [
      'vertical-flag 3 × 20 s per side',
      'tuck-flag 3 × 10 s per side',
      'one-leg-flag 3 × 8 s per side',
      'straddle-flag 3 × 6 s per side',
      'human-flag 1 × 5 s per side',
    ],
  })
  // What only one step asks for.
  const ofSteps = skills.flatMap(({ steps }) => steps.flatMap(({ exercise, needs }) => (needs ? [[exercise, needs.map(asText)]] : [])))
  expect(Object.fromEntries(ofSteps)).toEqual({
    'rto-push-up': ['rto-support-hold 3 × 15 s'],
    'negative-handstand-push-up': ['chest-to-wall-handstand 3 × 30 s'],
    'tuck-planche': ['pseudo-planche-push-up 3 × 8'],
    'negative-muscle-up': ['straight-bar-dip 3 × 5'],
    'ring-muscle-up': ['negative-muscle-up 3 × 3, 5 s down'],
  })
})

test('what is about as hard as a goal, or harder, though of no family with it and no step to it', () => {
  expect(Object.fromEntries(skills.flatMap(({ id, alike }) => (alike ? [[id, alike]] : [])))).toEqual({
    'pistol-squat': ['dragon-squat'],
    'shrimp-squat': ['dragon-squat'],
    bridge: ['stand-to-stand-bridge'],
    'push-up': ['narrow-push-up', 'band-push-up', 'pseudo-planche-push-up', 'rto-push-up', 'handstand-push-up'],
    'wall-handstand': ['handstand-toe-pull', 'freestanding-handstand', 'handstand-push-up'],
    'handstand-push-up': ['freestanding-handstand-push-up'],
    'freestanding-handstand': ['freestanding-handstand-push-up'],
    dip: ['straight-bar-dip'],
    'pull-up': ['chin-up', 'neutral-grip-pull-up', 'chest-to-bar-pull-up', 'false-grip-pull-up', 'archer-pull-up', 'negative-one-arm-pull-up'],
    'l-sit': ['straddle-l-sit', 'v-sit'],
  })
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

  test('names as alike only what its steps and its goal’s family don’t say already, in amounts that can be compared', () => {
    const wrong = skills.flatMap(({ id, goal, steps, alike = [] }) => {
      const family: string[] = families.find((ids: string[]) => ids.includes(goal)) ?? []
      const said = [...steps.map(({ exercise }) => exercise), ...harderThan(goal), ...family] // (an easier one of the family is no alike)
      return [...alike.filter((one) => !library.has(one) || said.includes(one) || !(stepOf(one) || isHeld(one) === isHeld(goal))), ...twice(alike)].map(
        (one) => `${id}: ${one}`,
      )
    })
    expect(wrong).toEqual([])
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
