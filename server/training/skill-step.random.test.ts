// Moving to a step of a skill in made-up worlds: what is asked before (GET /api/skills/:id/step) is what the move then
// does to the plans, asking changes nothing, and no move changes a day before it starts. The cases that have a name are
// in skill-step.test.ts. A world is made from a number, which a failure names.
import { addDays } from '../../shared/dates.ts'
import type { StepMoved, StepPreview } from '../../shared/training/skills/answers.ts'
import { plannedReps } from '../../shared/training/skills/standing.ts'
import { skillOf } from '../../shared/training/skills/graph.ts'
import type { Skill, SkillStep } from '../../shared/training/skills/skills.ts'
import { appWithoutLogin, longTest, testDatabase } from '../testing/test-databases.ts'
import { addFromLibrary, type Call, callsTo, logSets } from '../testing/training.ts'
import { libraryEntry } from './starter.ts'

/** The skills moved in: one with two steps to choose from, one without. */
const worlds = ['front-lever', 'handstand-push-up'].map((id) => skillOf(id)!)

const today = '2026-12-07' // a Monday
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${today}T12:00:00`) })
})
afterEach(() => vi.useRealTimers())

type Entry = { weekday: number; exerciseId: number; sets: string; reps: string }
type Week = { startsOn: string; days: string[] }

/** Numbers from 0 to n - 1, the same ones for the same seed (mulberry32). */
function dice(seed: number) {
  let state = seed
  return (n: number) => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) % n
  }
}

const read = async <T>(call: Call, path: string) => (await call('get', path)).body as T
type Own = { id: number; name: string; libraryId: string | null; archived: boolean }

/**
 * What each exercise of the person's is: the library's it is linked to, else its id. The step a move goes to is also one
 * that only has its name, while none is linked to it.
 */
async function stepsById(call: Call, to?: string) {
  const own = await read<Own[]>(call, '/api/exercises')
  const named = to && !own.some(({ libraryId }) => libraryId === to) ? libraryEntry(to as SkillStep['exercise']).name : undefined
  return new Map(own.map(({ id, name, libraryId }) => [id, libraryId ?? (name === named ? to : `#${id}`)]))
}

/** Each usual plan's week, an entry as "weekday step sets × reps", in the order of the days. */
async function weeks(call: Call, to?: string): Promise<Week[]> {
  const steps = await stepsById(call, to)
  const all: Week[] = []
  for (const { id, startsOn } of await read<{ id: number; startsOn: string }[]>(call, '/api/plans')) {
    const entries = await read<Entry[]>(call, `/api/plan?plan=${id}`)
    all.push({ startsOn, days: entries.map(({ weekday, exerciseId, sets, reps }) => `${weekday} ${steps.get(exerciseId)} ${sets} × ${reps}`) })
  }
  return all
}

/** The weeks in force from a day on: the plan of that day as if it started then, and the later ones. */
function weeksFrom(all: Week[], date: string): Week[] {
  const inForce = Math.max(
    0,
    all.findLastIndex(({ startsOn }) => startsOn <= date),
  )
  return all.slice(inForce).map((week, index) => (index ? week : { ...week, startsOn: date }))
}

/** Everything there is of the training: what asking must not change. */
const everything = async (call: Call) =>
  JSON.stringify([
    await weeks(call),
    await read(call, '/api/plans'),
    await read(call, '/api/exercises'),
    await read(call, '/api/holidays'),
    await read(call, '/api/groups'),
  ])

/** The day before a day and the one a week before it, from the first plan's start on. */
async function daysBefore(call: Call, startsOn: string, first: string) {
  const days = []
  for (const date of [addDays(startsOn, -7), addDays(startsOn, -1)]) if (date >= first) days.push(await read(call, `/api/days/${date}`))
  return days
}

/** A person with one to four plans over time, steps of two skills in them (some theirs twice, or only by name), sets, a skip and a holiday. */
async function makeWorld(random: (n: number) => number) {
  const { orm } = await testDatabase()
  const call = callsTo(appWithoutLogin(orm))
  const pick = <T>(list: readonly T[]) => list[random(list.length)]
  await call('put', '/api/plans/1', {
    startsOn: pick(['2026-11-02', '2026-11-30', today, '2026-12-08']),
    note: pick(['', 'Mine', 'Front lever: Tuck front lever']),
  })
  const ids: number[] = []
  for (const { steps } of worlds)
    for (const { exercise } of steps) {
      const how = random(5)
      if (how > 1) ids.push((await addFromLibrary(call, exercise))[exercise])
      if (how === 4) ids.push(((await call('post', `/api/exercises/${ids.at(-1)}/copy`, { name: `${exercise} on rings` })).body as Own).id)
      if (how === 1) ids.push(((await call('post', '/api/exercises', { name: libraryEntry(exercise).name, groupIds: [] })).body as Own).id)
    }
  ids.push((await addFromLibrary(call, 'back-squat'))['back-squat'])
  const fill = async (planId: number, count: number) => {
    for (let i = 0; i < count; i++)
      await call('post', '/api/plan', {
        planId,
        weekday: 1 + random(4),
        exerciseId: pick(ids),
        sets: pick(['2', '3', '3–4']),
        reps: pick(['5', '8–12']),
        notes: '',
      })
  }
  await fill(1, 2 + random(6))
  for (const startsOn of ['2026-12-05', today, '2026-12-08', '2027-01-04']) {
    const starts = (await read<{ startsOn: string }[]>(call, '/api/plans')).at(-1)!.startsOn
    if (random(4) || startsOn <= starts) continue
    await fill(((await call('post', '/api/plans', { startsOn, note: pick(['', 'Later']) })).body as { id: number }).id, random(3))
  }
  for (const date of ['2026-12-03', today]) if (random(2)) await logSets(call, date, pick(ids), [8, 8])
  if (!random(3)) await call('put', `/api/days/${today}/exercises/${pick(ids)}/skip`)
  if (!random(3)) await call('post', '/api/holidays', { startsOn: pick([today, '2026-12-08']), endsOn: '2026-12-09' })
  if (!random(4)) {
    const archived = (await read<Own[]>(call, '/api/exercises')).find(({ id }) => id === pick(ids))
    if (archived) await call('put', `/api/exercises/${archived.id}`, { ...archived, archived: true })
  }
  return call
}

/** The weeks a preview says there will be after the move that takes the place of a step. */
const replaced = (before: Week[], { days, startsOn }: StepPreview, from: string, to: string) =>
  before.map((week) => {
    const changes = days.filter(({ plan }) => (plan ?? startsOn) === week.startsOn)
    const isOld = (entry: string) => entry.split(' ')[1] === from
    const weekdayOf = (entry: string) => Number(entry[0])
    return {
      startsOn: week.startsOn,
      days: week.days.flatMap((entry, index) => {
        if (!isOld(entry)) return [entry]
        const change = changes.find(({ weekday }) => weekday === weekdayOf(entry))!
        const isFirst = week.days.findIndex((other) => isOld(other) && weekdayOf(other) === weekdayOf(entry)) === index
        return isFirst && !change.isThere ? [`${change.weekday} ${to} ${change.sets} × ${change.reps}`] : []
      }),
    }
  })

/** The weeks after a move onto weekdays: at the end of each day that doesn't have the step. */
const added = (before: Week[], weekdays: number[], to: string, entry: string) =>
  before.map(({ startsOn, days }) => {
    const missing = weekdays.filter((weekday) => !days.some((day) => day.startsWith(`${weekday} ${to} `)))
    return { startsOn, days: [...days, ...missing.map((weekday) => `${weekday} ${to} ${entry}`)].sort((a, b) => Number(a[0]) - Number(b[0])) }
  })

/** Asks what a move of the skill would do, moves, and holds the plans and the days before against it. */
async function moveAsAsked(call: Call, skill: Skill, random: (n: number) => number) {
  const steps = skill.steps.map(({ exercise }) => exercise)
  const to = steps[random(steps.length)]
  const from = steps.filter((step) => step !== to)[random(steps.length - 1)]
  const path = `/api/skills/${skill.id}/step`
  const before = await everything(call)
  const asked = await read<StepPreview>(call, `${path}?to=${to}&from=${from}`)
  expect(await everything(call)).toBe(before)

  const all = await weeks(call, to)
  const inForce = weeksFrom(all, asked.startsOn)
  const past = await daysBefore(call, asked.startsOn, all[0].startsOn)
  const { target } = skill.steps.find(({ exercise }) => exercise === to)!
  const entry = `${target.sets} × ${plannedReps(target, libraryEntry(to).measure ?? 'reps')}`
  const free = [1, 2, 3, 4, 5].filter((weekday) => !asked.taken.includes(weekday))
  const weekdays = [...asked.taken, free[random(free.length)], ...(random(2) ? [free[random(free.length)]] : [])]
  const expected = asked.replaces ? replaced(inForce, asked, from, to) : added(inForce, [...new Set(weekdays)], to, entry)
  const moved = (await call('post', path, asked.replaces ? { to, from } : { to, weekdays })).body as StepMoved

  const after = await weeks(call, to)
  expect(weeksFrom(after, asked.startsOn)).toEqual(expected)
  expect(moved.holidayUntil).toBe(asked.holidayUntil)
  expect(after[0]).toEqual(all[0].startsOn < asked.startsOn ? all[0] : expect.anything())
  expect(moved.startsOn).toBe(expected.find(({ days }) => days.some((day) => day.split(' ')[1] === to))!.startsOn)
  expect(await daysBefore(call, asked.startsOn, all[0].startsOn)).toEqual(past)
  // Asked again: the step is on each of these days, or takes no other's place.
  const again = await read<StepPreview>(call, `${path}?to=${to}&from=${from}`)
  expect(again.replaces && asked.replaces).toBe(false)
  if (!asked.replaces) expect(again.replaces ? weekdays : again.taken).toEqual(expect.arrayContaining(weekdays))
  return asked.replaces
}

test(
  'a move does what was asked before it, and changes no day before it starts',
  async () => {
    const seen = { replaced: 0, added: 0 }
    for (let seed = 1; seed <= 20; seed++) {
      const random = dice(seed)
      const call = await makeWorld(random)
      for (let n = 1; n <= 3; n++) {
        const replaces = await moveAsAsked(call, worlds[random(2)], random).catch((cause) => {
          throw new Error(`World ${seed}, move ${n}: ${(cause as Error).message}`, { cause })
        })
        seen[replaces ? 'replaced' : 'added']++
      }
    }
    expect(Math.min(seen.replaced, seen.added)).toBeGreaterThan(10) // the worlds are of both kinds
  },
  longTest(60_000),
)
