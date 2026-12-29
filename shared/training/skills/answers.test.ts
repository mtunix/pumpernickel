// A skill as the API answers it (docs/reference/how-it-counts.md, "Skills"): the state of each step, the one a person
// is on, the needs, the best session and the line, from what they logged and plan. Expected values are the spec's.
import type { SetValues } from '../rules.ts'
import { starterExercises } from '../starter/exercises.ts'
import { exercisesOf, skillDetail, skillSummary, type OwnExercise } from './answers.ts'
import { skillOf } from './graph.ts'
import { type Skill, skills } from './skills.ts'

const set = (reps: number, more: Partial<SetValues> = {}): SetValues => ({ reps, weightKg: null, easierReps: null, timedReps: null, bands: null, ...more })
type Log = Record<string, number[] | { sets: SetValues[]; setting?: number; cutShort?: boolean }>
type Own = Partial<Omit<OwnExercise, 'sessions'>> & { log?: Log }

let ids = 0
/** One of the person's exercises, logged as its library exercise is, with its sets by date. */
function own(libraryId: string, { log = {}, ...more }: Own = {}): OwnExercise {
  const sessions = Object.entries(log).map(([date, given]) => {
    const { sets, setting = null, cutShort = false } = Array.isArray(given) ? { sets: given.map((n) => set(n)) } : given
    return { date, sets, setting, rpe: null, bodyKg: null, cutShort }
  })
  const measure = starterExercises.find(({ id }) => id === libraryId)?.measure ?? 'reps'
  return { id: ++ids, libraryId, track: 'amount', measure, archived: false, sessions, milestones: [], doneOn: Object.keys(log), ...more }
}

const [frontLever, handstandPushUp, wallHandstand, pullUp] = ['front-lever', 'handstand-push-up', 'wall-handstand', 'pull-up'].map((id) => skillOf(id)!)
const today = '2026-10-19'
/** The detail of a skill today. plan: the weekdays each of the exercises is planned on, in their order. */
const detail = (skill = frontLever, exercises: OwnExercise[] = [], plan: number[][] = [], on = today) =>
  skillDetail(skill, {
    own: exercises,
    planned: plan.flatMap((weekdays, i) => weekdays.map((weekday) => ({ exerciseId: exercises[i].id, weekday }))),
    followed: true,
    on,
  })
const states = (...args: Parameters<typeof detail>) => detail(...args).steps.map(({ state }) => state)
/** The states, and the step the person is on. */
const place = (...args: Parameters<typeof detail>) => [...states(...args), detail(...args).step]

const tuck = 'tuck-front-lever'
const advanced = 'advanced-tuck-front-lever'
const oneLeg = 'one-leg-front-lever'
const straddle = 'straddle-front-lever'
const lever = 'front-lever'
const full = [15, 15, 15]
const twice = { '2026-10-05': full, '2026-10-08': full }

describe('the states and the step one is on', () => {
  test('nothing logged or planned: the first step, all of them open', () => {
    expect(place()).toEqual(['open', 'open', 'open', 'open', 'open', tuck])
    expect(skillSummary(frontLever, { own: [], planned: [], followed: false, on: today })).toEqual({
      id: 'front-lever',
      followed: false,
      step: tuck,
      level: 1,
      levels: 4,
      done: false,
    })
  })

  test('reached: two sessions in a row at some time, by the target alone, whatever is planned', () => {
    const log = { '2025-03-03': [15, 15], '2025-03-10': [15, 15] } // two sets are enough, however many are planned
    expect(states(frontLever, [own(tuck, { log })])[0]).toBe('reached')
    expect(states(frontLever, [own(tuck, { log: { '2025-03-03': full, '2025-03-24': full } })])[0]).toBe('open') // 21 days between
    expect(states(frontLever, [own(tuck, { log: { '2025-03-03': full, '2025-03-23': full } })])[0]).toBe('reached') // 20
    expect(states(frontLever, [own(tuck, { log: { '2025-03-03': full, '2025-03-05': [15, 15, 14], '2025-03-07': full } })])[0]).toBe('open')
  })

  test('on the planned step, also once it is reached, until one moves', () => {
    expect(place(frontLever, [own(tuck)], [[1, 4]])).toEqual(['training', 'open', 'open', 'open', 'open', tuck])
    expect(place(frontLever, [own(tuck, { log: twice })], [[1, 4]])).toEqual(['reached', 'open', 'open', 'open', 'open', tuck])
    expect(place(frontLever, [own(tuck, { log: twice }), own(advanced)], [[], [1, 4]])).toEqual(['reached', 'training', 'open', 'open', 'open', advanced])
  })

  test('of two steps planned at once, the later one', () => {
    expect(place(frontLever, [own(advanced), own(tuck)], [[4], [1]])).toEqual(['training', 'training', 'open', 'open', 'open', advanced])
  })

  test('back a step: on the planned one, though the harder one was done last week', () => {
    const harder = own(advanced, { log: { '2026-10-12': [6, 5], '2026-10-15': [5, 5] } })
    expect(place(frontLever, [own(tuck, { log: twice }), harder], [[1, 4]])).toEqual(['reached', 'open', 'open', 'open', 'open', tuck])
  })

  test('someone who starts at the third step has passed those before it', () => {
    expect(place(frontLever, [own(oneLeg)], [[1]])).toEqual(['passed', 'passed', 'training', 'open', 'open', oneLeg])
    expect(place(frontLever, [own(straddle)], [[1]])).toEqual(['passed', 'passed', 'open', 'training', 'open', straddle]) // beside the one leg, not after it
  })

  test('nothing planned: what was done in the last 21 days, then the one after the furthest', () => {
    const list = [own(tuck, { log: twice }), own(advanced, { log: { '2026-10-12': [8, 8, 8] } })]
    expect(place(frontLever, list, [], '2026-11-01')).toEqual(['reached', 'training', 'open', 'open', 'open', advanced]) // 20 days ago
    expect(place(frontLever, list, [], '2026-11-02')).toEqual(['reached', 'open', 'open', 'open', 'open', advanced])
    expect(place(frontLever, [list[0]], [], '2026-10-28')).toEqual(['reached', 'open', 'open', 'open', 'open', tuck])
    expect(place(frontLever, [list[0]], [], '2026-10-29')).toEqual(['reached', 'open', 'open', 'open', 'open', advanced])
  })

  test('back after a year: the step after the furthest, of two the one done last', () => {
    const on = (...ids: string[]) => ids.map((id) => own(id, { log: { '2025-10-06': [8, 8, 8] } }))
    expect(place(frontLever, on(tuck, advanced, straddle))).toEqual(['passed', 'passed', 'open', 'open', 'open', straddle])
    expect(place(frontLever, on(tuck, advanced))).toEqual(['passed', 'open', 'open', 'open', 'open', advanced])
    expect(place(frontLever, [own(oneLeg, { log: { '2025-10-06': [10, 10, 10], '2025-10-09': [10, 10, 10] } })])).toEqual([
      'passed',
      'passed',
      'reached',
      'open',
      'open',
      lever,
    ])
  })

  test('a try under a third of the target, for fun, is no training and passes nothing', () => {
    const tried = (seconds: number) => place(frontLever, [own(lever, { log: { '2026-10-15': [seconds] } })])
    expect(tried(1)).toEqual(['open', 'open', 'open', 'open', 'open', tuck])
    expect(tried(2)).toEqual(['passed', 'passed', 'passed', 'passed', 'training', lever])
    expect(place(frontLever, [own(lever, { log: { '2026-10-15': [1] } })], [[1]]).at(-1)).toBe(lever) // planned, it is
  })
})

describe('the goal', () => {
  test('one session reaches it, and one is on it from then on', () => {
    const done = detail(frontLever, [own(lever, { log: { '2025-06-02': [3, 5] } })])
    expect(done).toMatchObject({ step: lever, level: 4, levels: 4, done: true })
    expect(done.steps.map(({ state }) => state)).toEqual(['passed', 'passed', 'passed', 'passed', 'reached'])
    expect(detail(frontLever, [own(lever, { log: { '2025-06-02': [4, 4] } })]).done).toBe(false)
    const pushUps = (...amounts: number[]) => detail(handstandPushUp, [own('handstand-push-up', { log: { '2026-10-15': amounts } })]).done
    expect([pushUps(5, 5, 5), pushUps(5, 5), pushUps(5, 5, 4), pushUps(5)]).toEqual([true, true, false, false])
  })

  test('done, one is still on an easier step that is planned', () => {
    const list = [own('pike-push-up'), own('handstand-push-up', { log: { '2025-06-02': [5, 5, 5] } })]
    expect(detail(handstandPushUp, list, [[1]])).toMatchObject({ step: 'pike-push-up', level: 1, done: true })
  })

  test('a milestone entered by hand reaches it, without help, but no other step', () => {
    const milestone = (libraryId: string, reps: number, weightKg: number | null = null) =>
      detail(frontLever, [own(libraryId, { milestones: [{ date: '2024-05-01', reps, weightKg }] })])
    expect(milestone(lever, 5).done).toBe(true)
    expect(milestone(lever, 4)).toMatchObject({ done: false, step: lever }) // done before: the others are passed
    expect(milestone(lever, 1)).toMatchObject({ done: false, step: tuck }) // under a third of it: only a try
    expect(milestone(lever, 5, -10).done).toBe(false)
    expect(milestone(tuck, 30).steps[0].state).toBe('open')
  })
})

describe('who is further than the steps', () => {
  const [hang, band, pull] = ['dead-hang', 'band-assisted-pull-up', 'pull-up']
  const allPassed = ['passed', 'passed', 'passed', 'passed']

  test('pull-ups without ever a dead hang: at the goal, the steps before it passed, reached or not', () => {
    const pulls = (...amounts: number[]) => detail(pullUp, [own(pull, { log: { '2025-10-06': amounts } })])
    expect(pulls(8, 8, 8)).toMatchObject({ step: pull, level: 4, done: true })
    expect(pulls(8, 8, 8).steps.map(({ state }) => state)).toEqual([...allPassed, 'reached'])
    expect(pulls(5, 4, 4)).toMatchObject({ step: pull, level: 4, done: false })
    expect(pulls(2, 1)).toMatchObject({ step: hang, done: false }) // under a third of 8: only tried
  })

  /** Sets of so many reps with kg added. */
  const heavy = (...amounts: number[]) => ({ sets: amounts.map((n) => set(n, { weightKg: 20 })) })
  /** One exercise with one session, two weeks ago. */
  const only = (id: string, sets: number[] | { sets: SetValues[] }, more: Own = {}) => [own(id, { log: { '2026-10-05': sets }, ...more })]
  const skill = (id: string) => skillOf(id)!
  /** Which of these skills have their goal reached. */
  const doneOf = (exercises: OwnExercise[], ...ids: string[]) => ids.filter((id) => detail(skill(id), exercises).done)

  test('a harder variation of the goal, in as many sets of half as much: the goal is reached, with every step before it', () => {
    const weighted = (...amounts: number[]) => detail(pullUp, only('weighted-pull-up', heavy(...amounts), { track: 'weighted' }))
    expect(weighted(4, 4, 4)).toMatchObject({ step: pull, level: 4, done: true, line: [] })
    expect(weighted(4, 4, 4).steps.map(({ state }) => state)).toEqual([...allPassed, 'reached'])
    expect(weighted(4, 4, 4).steps.at(-1)).toMatchObject({ best: null, exerciseId: null })
    expect([weighted(5, 5).done, weighted(5).done, weighted(4, 4, 3).done]).toEqual([true, false, false]) // two sets are enough, as ever
    // An easier step that is planned is still the one they are on.
    expect(detail(pullUp, [own(hang), ...only('weighted-pull-up', heavy(5, 5, 5))], [[1]])).toMatchObject({ step: hang, level: 1, done: true })
  })

  test('only something harder, but less than that: at the goal, still open, not back at the first step', () => {
    const weighted = detail(pullUp, only('weighted-pull-up', heavy(3, 3, 3), { track: 'weighted' }))
    expect(weighted).toMatchObject({ step: pull, level: 4, done: false })
    expect(weighted.steps.map(({ state }) => state)).toEqual([...allPassed, 'open'])
    const pushUps = (id: string, sets: number[], more: Own = {}) => detail(skill('push-up'), only(id, sets, more))
    expect(pushUps('one-arm-push-up', [2, 2, 2])).toMatchObject({ step: 'push-up', level: 3, done: false }) // little for 3 × 8, but not for 3 × 5 on one arm
    expect(pushUps('decline-push-up', [8, 8, 8], { track: 'sets' })).toMatchObject({ step: 'push-up', done: false }) // it can't be judged, but was trained
    // Without kg weighted pull-ups are no harder ones; with a band's help nothing is.
    expect(detail(pullUp, only('weighted-pull-up', [3, 3, 3], { track: 'weighted' })).step).toBe(hang)
    const helped = { sets: [set(5, { bands: [1] }), set(5, { bands: [1] })] }
    expect(pushUps('archer-push-up', helped as never, { track: 'bands', assisted: true })).toMatchObject({ step: 'wall-push-up', done: false })
  })

  test('only something about as hard, of no family with the goal: at the goal, open; it reaches no goal and meets no need', () => {
    const stand = (id: string, exercise: string, sets: number[] | { sets: SetValues[] }, more: Own = {}) => detail(skill(id), only(exercise, sets, more))
    const twelve = [12, 12, 12]
    const chins = stand('pull-up', 'chin-up', twelve)
    expect(chins).toMatchObject({ step: pull, level: 4, done: false })
    expect(chins.steps.map(({ state }) => state)).toEqual([...allPassed, 'open'])
    expect(stand('front-lever', 'chin-up', twelve).needs.map(({ met }) => met)).toEqual([false, false, false])
    expect(stand('pull-up', 'archer-pull-up', [5, 5, 5])).toMatchObject({ step: pull, done: false })
    expect(stand('pull-up', 'negative-one-arm-pull-up', [1, 1])).toMatchObject({ step: pull, done: false }) // of its own 3 × 3
    expect(stand('dip', 'straight-bar-dip', [8, 8, 8])).toMatchObject({ step: 'dip', done: false })
    expect(stand('shrimp-squat', 'dragon-squat', [3, 3, 3])).toMatchObject({ step: 'shrimp-squat', done: false })
    // A try of it says nothing, nor a band's help; a milestone does, and one that logs only its sets.
    expect(stand('pull-up', 'chin-up', [2, 2])).toMatchObject({ step: hang })
    expect(stand('pull-up', 'chin-up', { sets: [set(8, { weightKg: -20 })] }, { track: 'weighted' })).toMatchObject({ step: hang })
    expect(detail(pullUp, [own('chin-up', { milestones: [{ date: '2024-05-01', reps: 5, weightKg: null }] })])).toMatchObject({ step: pull, done: false })
    expect(stand('pull-up', 'chin-up', twelve, { track: 'sets' })).toMatchObject({ step: pull, done: false })
    // An easier step in training is still the one they are on.
    expect(detail(pullUp, [own(hang), ...only('chin-up', twelve)], [[1]])).toMatchObject({ step: hang, level: 1, done: false })
  })

  test('a single rep of something harder is a try: it reaches nothing and passes nothing', () => {
    expect(detail(pullUp, only('weighted-pull-up', heavy(1), { track: 'weighted' }))).toMatchObject({ step: hang, done: false })
    expect(detail(skill('push-up'), only('decline-push-up', [1]))).toMatchObject({ step: 'wall-push-up', done: false })
    expect(detail(skill('push-up'), only('one-arm-push-up', [1]))).toMatchObject({ step: 'wall-push-up', done: false })
    expect(detail(skill('dip'), only('ring-dip', [1]))).toMatchObject({ step: 'support-hold', done: false })
    const oneHeavy = [own(pull, { track: 'weighted', log: { '2026-10-05': [5, 4, 4], '2026-10-08': heavy(1) } })]
    expect(detail(pullUp, oneHeavy)).toMatchObject({ step: pull, done: false })
  })

  test('the exercise itself with kg is harder too, though its family has no weighted one: only weighted dips', () => {
    const dips = (...amounts: number[]) => only('dip', heavy(...amounts), { track: 'weighted' })
    expect(detail(skill('dip'), dips(5, 5, 5))).toMatchObject({ step: 'dip', done: true })
    expect(detail(skill('dip'), dips(3, 3, 3))).toMatchObject({ step: 'dip', done: false })
    const mixed = (...sets: SetValues[]) => doneOf(only('dip', { sets }, { track: 'weighted' }), 'dip')
    expect(mixed(set(8), set(4, { weightKg: 20 }), set(4, { weightKg: 20 }))).toEqual(['dip']) // a set does either
    expect(mixed(set(5), set(4, { weightKg: 20 }), set(4, { weightKg: 20 }))).toEqual([]) // three sets, so three are asked
    expect(mixed(set(4, { weightKg: -20 }), set(4, { weightKg: -20 }))).toEqual([])
    const milestones = (reps: number, weightKg: number | null) => doneOf([own('dip', { milestones: [{ date: '2024-05-01', reps, weightKg }] })], 'dip')
    expect([milestones(4, 20), milestones(3, 20), milestones(4, null), milestones(4, -20)]).toEqual([['dip'], [], [], []])
  })

  test('a skill that is reached and asked for as much of it: only muscle-ups, only one-arm pull-ups, only free handstands', () => {
    const muscleUps = only('bar-muscle-up', [3, 3, 3])
    expect(doneOf(muscleUps, 'muscle-up', 'pull-up', 'dip', 'push-up', 'one-arm-pull-up')).toEqual(['muscle-up', 'pull-up', 'dip'])
    expect(detail(skill('muscle-up'), muscleUps).needs.map(({ met }) => met)).toEqual([true, true, true]) // what it asked for itself
    const met = (id: string, exercises: OwnExercise[]) => detail(skill(id), exercises).needs.flatMap(({ exercise, met }) => (met ? [exercise] : []))
    expect(met('front-lever', muscleUps)).toEqual([pull])
    expect(met('one-arm-pull-up', muscleUps)).toEqual([]) // 12 are more than the 10 a muscle-up asks for
    const oneArm = only('one-arm-pull-up', [1])
    expect(doneOf(oneArm, 'pull-up', 'one-arm-pull-up', 'dip')).toEqual(['pull-up', 'one-arm-pull-up'])
    expect(met('muscle-up', oneArm)).toEqual([pull])
    expect(doneOf(only('freestanding-handstand', [10, 10, 10]), 'wall-handstand')).toEqual(['wall-handstand'])
    expect(doneOf(only('back-lever', [5]), 'back-lever', 'pull-up')).toEqual(['back-lever']) // it asks for 5, no 8
    // All the way down: ring muscle-ups ask for ring dips, and those for dips.
    expect(doneOf(only('ring-muscle-up', [1]), 'ring-dip', 'dip', 'pull-up')).toEqual(['ring-dip', 'dip', 'pull-up'])
  })

  describe('by what the goal was reached, where its own sets without kg don’t say so', () => {
    const by = (id: string, exercises: OwnExercise[]) => detail(skill(id), exercises).reachedBy
    const date = '2026-10-05'
    const logged = (id: string, log: Log) => own(id, { track: 'weighted', log })

    test('nothing to say: not reached, by its own sets, by its own milestone', () => {
      expect(by('dip', [])).toBeNull()
      expect(by('dip', only('dip', heavy(3, 3, 3), { track: 'weighted' }))).toBeNull()
      expect(by('dip', only('dip', [8, 8, 8]))).toBeNull()
      expect(by('dip', [own('dip', { milestones: [{ date, reps: 8, weightKg: null }] })])).toBeNull()
    })

    test('its own sets with kg, those that count, as many as the target asks for', () => {
      const dips = (...sets: SetValues[]) => by('dip', only('dip', { sets }, { track: 'weighted' }))
      const kg = { weightKg: 20 }
      expect(by('dip', only('dip', heavy(5, 5, 5, 4), { track: 'weighted' }))).toEqual({ date, exercise: 'dip', amounts: [5, 5, 5], weighted: true })
      expect(dips(set(6), set(8), set(5, kg), set(4, kg))).toMatchObject({ amounts: [8, 5, 4], weighted: true }) // (6 without kg don't)
      expect(dips(set(8), set(8), set(8), set(5, kg))).toBeNull() // enough without
      const milestones = [{ date, reps: 4, weightKg: 20 }]
      expect(by('dip', [own('dip', { milestones })])).toEqual({ date, exercise: 'dip', amounts: [4], weighted: true })
    })

    test('a harder exercise, with kg or not', () => {
      const weighted = only('weighted-pull-up', heavy(5, 5, 5), { track: 'weighted' })
      expect(by('pull-up', weighted)).toEqual({ date, exercise: 'weighted-pull-up', amounts: [5, 5, 5], weighted: true })
      expect(by('dip', only('ring-dip', [6, 5]))).toEqual({ date, exercise: 'ring-dip', amounts: [6, 5], weighted: false })
    })

    test('a skill that asks for it, the one that was trained: ring muscle-ups for the dip, not the ring dip between them', () => {
      expect(by('pull-up', only('bar-muscle-up', [1]))).toEqual({ date, skill: 'muscle-up' })
      expect(by('muscle-up', only('bar-muscle-up', [1]))).toBeNull()
      for (const id of ['dip', 'ring-dip', 'pull-up']) expect(by(id, only('ring-muscle-up', [1]))).toEqual({ date, skill: 'ring-muscle-up' })
      // A skill reached by something harder itself is still what says it.
      expect(by('push-up', only('deep-handstand-push-up', [5, 5, 5]))).toEqual({ date, skill: 'handstand-push-up' })
    })

    test('of several its own sets without kg, however long ago; else the latest, on one day the exercise before the skill', () => {
      const [plain, kg] = [own('dip', { log: { '2024-05-01': [8, 8, 8] } }), logged('dip', { '2026-10-08': heavy(5, 5, 5) })]
      const [rings, muscleUp] = [(on: string) => own('ring-dip', { log: { [on]: [8, 8, 8] } }), own('bar-muscle-up', { log: { '2026-10-09': [1] } })]
      expect(by('dip', [plain, kg, muscleUp])).toBeNull()
      expect(by('dip', [kg, rings('2026-10-01')])).toMatchObject({ date: '2026-10-08', exercise: 'dip' })
      expect(by('dip', [kg, rings('2026-10-01'), muscleUp])).toEqual({ date: '2026-10-09', skill: 'muscle-up' })
      expect(by('dip', [kg, rings('2026-10-09'), muscleUp])).toMatchObject({ date: '2026-10-09', exercise: 'ring-dip' }) // (its skill is reached too)
    })
  })

  test('something harder that counts otherwise, reps for seconds, goes by half of its own target', () => {
    const met = (id: string, sets: number[]) => detail(skill('l-sit'), only(id, sets)).needs.map(({ met }) => met)
    expect([met('dip', [4, 4, 4]), met('dip', [3, 3, 3]), met('support-hold', [15, 15, 15])]).toEqual([[true], [false], [true]])
  })

  test('a step done with bands is reached with them, and passes those before it; bands under the goal stay help', () => {
    const sets = [8, 8, 8].map((n) => set(n, { bands: [1] }))
    const log = { '2026-10-12': { sets }, '2026-10-15': { sets } }
    const banded = { track: 'bands', assisted: true, log }
    const answer = detail(pullUp, [own(band, banded)])
    expect(answer.steps.map(({ state }) => state)).toEqual(['passed', 'passed', 'open', 'reached', 'open'])
    expect(answer).toMatchObject({ step: band, level: 3, done: false })
    expect(answer.steps[3].best).toEqual({ date: '2026-10-15', amounts: [8, 8, 8] })
    expect(answer.line.at(-1)).toMatchObject({ exercise: band, amount: 8 })
    expect(detail(pullUp, [own(pull, banded)])).toMatchObject({ step: pull, done: false })
  })
})

test('a goal of one rep: reached with it, one is on it from then on', () => {
  const target = { sets: 1, amount: 1 }
  const once: Skill = { ...pullUp, steps: [...pullUp.steps.slice(0, -1), { ...pullUp.steps.at(-1)!, target }] }
  const pulls = (...amounts: number[]) => detail(once, [own('pull-up', { log: { '2026-10-15': amounts } })])
  expect(pulls(0, 1)).toMatchObject({ step: 'pull-up', done: true, line: [{ level: 4, amount: 1, value: 4.99 }] })
  expect(pulls(0, 0)).toMatchObject({ step: 'dead-hang', done: false }) // tried without a rep: it passes nothing
})

describe('the exercises of one’s own', () => {
  test('one of a step: the one in use, its weekdays; an archived one keeps its history only', () => {
    const old = own(tuck, { archived: true, log: twice })
    const untracked = own(tuck, { track: 'sets' })
    const copy = own(tuck)
    const steps = detail(frontLever, [old, copy], [[], [4, 1, 4]]).steps
    expect(steps[0]).toMatchObject({ exerciseId: copy.id, tracked: true, planned: [1, 4], state: 'reached' })
    expect(steps[1]).toEqual({
      exercise: advanced,
      target: { sets: 3, amount: 12 },
      level: 2,
      state: 'open',
      exerciseId: null,
      tracked: true,
      planned: [],
      best: null,
    })
    expect(detail(frontLever, [old]).steps[0].exerciseId).toBeNull()
    expect(detail(frontLever, [own(tuck), copy], [[], [1]]).steps[0].exerciseId).toBe(copy.id) // of two, the planned one
    expect(detail(frontLever, [untracked, copy]).steps[0].exerciseId).toBe(copy.id) // else one that can be judged
    expect(detail(frontLever, [untracked, copy], [[1]]).steps[0].exerciseId).toBe(untracked.id) // planned comes before judged
    const added = own(tuck, { track: 'sets' })
    expect(detail(frontLever, [copy, added], [[], [1]]).steps[0].exerciseId).toBe(added.id)
  })

  test('several of one step: their sessions together by date', () => {
    const [a, b] = [own(tuck, { log: { '2026-10-05': [15], '2026-10-08': full } }), own(tuck, { log: { '2026-10-05': [15, 15] } })]
    expect(states(frontLever, [a, b])[0]).toBe('reached')
    expect(states(frontLever, [a])[0]).toBe('training') // one set on the 5th
    // Changed from one to the other after a set: the day wasn't cut short, and missed.
    const whole = own(tuck, { log: { ...twice, '2026-10-06': [9] } })
    const short = own(tuck, { log: { '2026-10-06': { sets: [set(9)], cutShort: true } } })
    expect(states(frontLever, [whole, short])[0]).toBe('training')
    // A copy at a setting of its own is compared with itself alone.
    const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' } as const
    const pike = (setting: number, date: string) => own('pike-push-up', { setting: feet, log: { [date]: { sets: [set(8), set(8)], setting } } })
    expect(states(handstandPushUp, [pike(40, '2026-10-05'), pike(60, '2026-10-08')])[0]).toBe('reached')
  })

  test('an easier setting the second time doesn’t reach it', () => {
    const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' } as const
    const at = (setting: number) => ({ sets: [set(8), set(8), set(8)], setting })
    const pike = (first: number, second: number) =>
      states(handstandPushUp, [own('pike-push-up', { setting: feet, log: { '2026-10-05': at(first), '2026-10-08': at(second) } })])[0]
    expect([pike(60, 60), pike(60, 55), pike(55, 60)]).toEqual(['reached', 'reached', 'training'])
  })

  test('one that notes no amount can’t be judged, but is trained and passes those before it', () => {
    const list = [own(advanced, { track: 'sets', log: { '2026-10-15': [12, 12, 12] } }), own(oneLeg, { track: 'sets', doneOn: ['2025-01-07'] })]
    const { steps, line } = detail(frontLever, list)
    expect(steps.map(({ state, tracked }) => [state, tracked])).toEqual([
      ['passed', true],
      ['training', false],
      ['open', false],
      ['open', true],
      ['open', true],
    ])
    expect(steps[1].best).toBeNull()
    expect(line).toEqual([])
    const counted = { measure: 'reps', milestones: [{ date: '2026-10-01', reps: 20, weightKg: null }] }
    expect(detail(frontLever, [own(lever, counted)]).done).toBe(false)
    expect(detail(frontLever, [own(lever, counted)]).step).toBe(tuck) // 20 reps are no 20 s: nothing is passed by them
    const inReps = own(tuck, { ...counted, log: twice })
    expect(detail(frontLever, [inReps], [[1]]).steps[0]).toMatchObject({ tracked: false, state: 'training', best: null })
  })
})

describe('what usually comes first', () => {
  const needs = (skill = frontLever, exercises: OwnExercise[] = []) => detail(skill, exercises).needs
  const met = (...args: Parameters<typeof needs>) => needs(...args).flatMap(({ exercise, met }) => (met ? [exercise] : []))

  test('the skill’s, then those of its steps, open at first', () => {
    expect(needs(handstandPushUp)).toEqual([
      { exercise: 'push-up', target: { sets: 3, amount: 8 }, met: false, before: null },
      { exercise: 'chest-to-wall-handstand', target: { sets: 3, amount: 30 }, met: false, before: 'negative-handstand-push-up' },
    ])
    expect(needs(wallHandstand)).toEqual([])
  })

  test('met by one session, however long ago, or by a milestone', () => {
    expect(met(frontLever, [own('pull-up', { log: { '2024-05-01': [8] } }), own('inverted-row', { log: { '2024-05-01': [8, 8] } })])).toEqual([
      'pull-up',
      'inverted-row',
    ])
    expect(met(frontLever, [own('pull-up', { log: { '2024-05-01': [7, 7] } }), own('inverted-row', { log: { '2024-05-01': [8, 8, 7] } })])).toEqual([])
    const milestones = [{ date: '2024-05-01', reps: 30, weightKg: null }]
    expect(met(frontLever, [own('hollow-hold', { milestones }), own('pull-up', { milestones: [{ ...milestones[0], weightKg: -20 }] })])).toEqual([
      'hollow-hold',
    ])
  })

  test('met by something harder, as a goal is: as many sets of half as much, or a milestone of that', () => {
    const weighted = (...sets: SetValues[]) => [own('weighted-pull-up', { track: 'weighted', log: { '2024-05-01': { sets } } })]
    expect(met(frontLever, weighted(set(4, { weightKg: 20 })))).toEqual(['pull-up']) // 1 × 8: one set
    expect(met(frontLever, weighted(set(3, { weightKg: 20 })))).toEqual([])
    expect(met(frontLever, weighted(set(5, { weightKg: -20 })))).toEqual([])
    expect(met(frontLever, weighted(set(5)))).toEqual([]) // five pull-ups without kg are no harder ones
    expect(met(frontLever, [own('pull-up', { track: 'weighted', log: { '2024-05-01': { sets: [set(4, { weightKg: 20 })] } } })])).toEqual(['pull-up'])
    expect(met(frontLever, [own('negative-pull-up', { log: { '2024-05-01': [10] } })])).toEqual([]) // an easier one
    const archer = (...amounts: number[]) => met(handstandPushUp, [own('archer-push-up', { log: { '2024-05-01': amounts } })])
    expect([archer(4, 4, 4), archer(1), archer(3, 3, 3)]).toEqual([['push-up'], [], []])
    const banded = { track: 'bands', assisted: true, log: { '2024-05-01': { sets: [1, 2, 3].map(() => set(5, { bands: [1] })) } } }
    expect(met(handstandPushUp, [own('archer-push-up', banded)])).toEqual([])
    const milestone = (reps: number) => met(handstandPushUp, [own('one-arm-push-up', { milestones: [{ date: '2024-05-01', reps, weightKg: null }] })])
    expect([milestone(4), milestone(3)]).toEqual([['push-up'], []])
  })

  test('the exercises to read for an answer: the steps, the needs, what is harder than these, and the skills that ask for as much of them', () => {
    const has = (skill: Skill, ...ids: string[]) => ids.filter((id) => exercisesOf(skill).includes(id))
    const all = ['pike-push-up', 'deep-handstand-push-up', 'push-up', 'decline-push-up', 'one-arm-push-up', 'chest-to-wall-handstand', 'freestanding-handstand']
    expect(has(handstandPushUp, ...all, 'pull-up', 'dip')).toEqual(all)
    expect(has(pullUp, 'weighted-pull-up', 'bar-muscle-up', 'ring-muscle-up', 'front-lever', 'back-lever', 'dip')).toEqual([
      'weighted-pull-up',
      'bar-muscle-up',
      'ring-muscle-up',
      'front-lever',
    ])
    expect(exercisesOf(pullUp)).toContain('chin-up')
    // Whatever was trained: with only these read the answer is the one with everything.
    const everything = [...new Set([...skills.flatMap(exercisesOf), ...skills.flatMap(({ alike = [] }) => alike)])].map((id) =>
      own(id, { log: { '2026-10-05': [60, 60, 60] } }),
    )
    for (const skill of skills) {
      const read = exercisesOf(skill)
      for (const trained of everything)
        expect(detail(skill, read.includes(trained.libraryId!) ? [trained] : []), `${skill.id}, ${trained.libraryId}`).toEqual(detail(skill, [trained]))
    }
  })
})

describe('the best session and the line', () => {
  test('the best is the one nearest the target, the latest of equals, with its sets without help', () => {
    const best = (log: Log) => detail(frontLever, [own(tuck, { track: 'weighted', log })]).steps[0].best
    expect(best({ '2026-10-05': [15, 9, 9], '2026-10-08': [12, 12, 12], '2026-10-12': [10, 10, 10] })).toEqual({ date: '2026-10-08', amounts: [12, 12, 12] })
    expect(best({ '2026-10-05': full, '2026-10-08': [20, 15, 15, 9] })).toEqual({ date: '2026-10-08', amounts: [20, 15, 15, 9] })
    const help = { weightKg: -10 }
    expect(best({ '2026-10-05': [6, 6], '2026-10-08': { sets: [set(9), set(15, help)] } })).toEqual({ date: '2026-10-05', amounts: [6, 6] }) // 0.4, then 0.3
    expect(best({ '2026-10-08': { sets: [set(15, help)] } })).toBeNull()
  })

  test('the level and the share of the target, 0.99 at most: a finished step is below the start of the next', () => {
    const list = [
      own(tuck, { log: { '2026-10-01': [15, 9, 6], '2026-10-05': full, '2026-10-08': [30, 9] } }),
      own(advanced, { log: { '2026-10-12': [6, 6, 6], '2026-10-15': [12] } }),
    ]
    const near = (value: number) => expect.closeTo(value, 6)
    expect(detail(frontLever, list).line).toEqual([
      { date: '2026-10-01', exercise: tuck, level: 1, amount: 15, value: near(1.666667) }, // 1, 0.6 and 0.4 of it
      { date: '2026-10-05', exercise: tuck, level: 1, amount: 15, value: near(1.99) },
      { date: '2026-10-08', exercise: tuck, level: 1, amount: 30, value: near(1.8) }, // two sets: 1 and 0.6
      { date: '2026-10-12', exercise: advanced, level: 2, amount: 6, value: near(2.5) },
      { date: '2026-10-15', exercise: advanced, level: 2, amount: 12, value: near(2.5) }, // one set of the two asked
    ])
  })

  test('one leg and straddle on one day are level: the higher share counts, whichever it is', () => {
    const day = (one: number, wide: number) =>
      detail(frontLever, [own(oneLeg, { log: { '2026-10-05': [one, one] } }), own(straddle, { log: { '2026-10-05': [wide, wide] } })]).line
    expect(day(5, 8)).toEqual([{ date: '2026-10-05', exercise: straddle, level: 3, amount: 8, value: 3.8 }])
    expect(day(8, 5)).toEqual([{ date: '2026-10-05', exercise: oneLeg, level: 3, amount: 8, value: 3.8 }])
  })

  test('two steps on one day: the higher value; cut short or all with help: no point', () => {
    const list = [
      own(tuck, {
        track: 'weighted',
        log: { '2026-10-05': full, '2026-10-08': { sets: [set(15)], cutShort: true }, '2026-10-12': { sets: [set(15, { weightKg: -10 })] } },
      }),
      own(advanced, { log: { '2026-10-05': [3, 3] } }),
    ]
    expect(detail(frontLever, list).line).toEqual([{ date: '2026-10-05', exercise: advanced, level: 2, amount: 3, value: 2.25 }])
  })
})
