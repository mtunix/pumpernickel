// The skills' routes for the client tests, answered from what a person logged and plans by the rules the server answers
// with (shared/training/skills/answers.ts), over the test API (test-api.ts), which answers everything else.
import { addDays } from '../../shared/dates.ts'
import { type OwnExercise, type SkillDetail, skillDetail, type StepMoved, type StepPreview } from '../../shared/training/skills/answers.ts'
import { stepOf } from '../../shared/training/skills/graph.ts'
import { type Skill, skills } from '../../shared/training/skills/skills.ts'
import { plannedReps } from '../../shared/training/skills/standing.ts'
import { starterExercises } from '../../shared/training/starter/exercises.ts'

/** What was logged and is planned, by library exercise. */
export type Trained = {
  /** Sessions: how many days before `on`, and the reps or seconds of each set. */
  logged?: Record<string, [daysAgo: number, amounts: number[]][]>
  /** The kg added in every set of one. */
  kg?: Record<string, number>
  /** Its weekdays (1–7) in the usual plan. */
  planned?: Record<string, number[]>
  /** Those that log only their sets. */
  untracked?: string[]
  /** Ids of the person's exercises, where a test needs them to be the test API's. */
  ids?: Record<string, number>
}

/** A skill as the server answers it on a date. */
export function skillOnDay(
  skill: Skill,
  on: string,
  followed: boolean,
  { logged = {}, kg = {}, planned = {}, untracked = [], ids = {} }: Trained = {},
): SkillDetail {
  const mine = [...new Set([...Object.keys(logged), ...Object.keys(planned)])]
  const idOf = (libraryId: string) => ids[libraryId] ?? 100 + mine.indexOf(libraryId)
  const own = mine.map((libraryId): OwnExercise => {
    const sessions = (logged[libraryId] ?? [])
      .map(([daysAgo, amounts]) => ({
        date: addDays(on, -daysAgo),
        setting: null,
        rpe: null,
        bodyKg: null,
        sets: amounts.map((reps, i) => ({ setNumber: i + 1, reps, weightKg: kg[libraryId] ?? null, easierReps: null, timedReps: null })),
      }))
      .sort((a, b) => (a.date < b.date ? -1 : 1))
    return {
      id: idOf(libraryId),
      libraryId,
      measure: starterExercises.find(({ id }) => id === libraryId)?.measure ?? 'reps',
      track: untracked.includes(libraryId) ? 'sets' : kg[libraryId] ? 'weighted' : 'amount',
      setting: null,
      archived: false,
      sessions,
      milestones: [],
      doneOn: sessions.map(({ date }) => date),
    }
  })
  const entries = Object.entries(planned).flatMap(([libraryId, weekdays]) => weekdays.map((weekday) => ({ exerciseId: idOf(libraryId), weekday })))
  return skillDetail(skill, { own, planned: entries, followed, on })
}

/** What a move would do, as the server answers it for one plan of 3 sets a day, in force from today. */
function stepPreview(on: string, { planned = {} }: Trained, to: string, from: string | null): StepPreview {
  const taken = planned[to] ?? []
  const old = planned[from ?? ''] ?? []
  const measure = starterExercises.find(({ id }) => id === to)?.measure ?? 'reps'
  const reps = plannedReps(stepOf(to)!.step.target, measure)
  return {
    replaces: old.length > 0,
    startsOn: on,
    holidayUntil: null,
    days: old.map((weekday) => ({ plan: null, weekday, sets: '3', reps, isThere: taken.includes(weekday) })),
    taken: old.length ? [] : taken,
  }
}

/**
 * Answers the skills' routes: call it after startTestApi. trained may be changed as the test goes on. onStep: the answer
 * to a move (or an Error, refused with its message); steps: the moves asked for; previewed: what the preview says
 * otherwise (a holiday, later plans).
 */
export function answerSkills(
  on: string,
  trained: Trained = {},
  {
    followed = [] as string[],
    onStep,
    previewed,
  }: { followed?: string[]; onStep?: (body: unknown) => StepMoved | Error; previewed?: Partial<StepPreview> } = {},
) {
  const through = globalThis.fetch
  const following = new Set(followed)
  const steps: unknown[] = []
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const answer = (skill: Skill) => skillOnDay(skill, on, following.has(skill.id), trained)

  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const [, id, what] = /^\/api\/skills(?:\/([^/]+))?(?:\/(followed|step))?(?:\?.*)?$/.exec(url) ?? []
    if (!url.startsWith('/api/skills')) return through(url, init)
    if (!id) return json(skills.map(answer).map(({ id, followed, step, level, levels, done }) => ({ id, followed, step, level, levels, done })))
    const skill = skills.find((one) => one.id === id)
    if (!skill) return json({ error: 'No such skill' }, 404)
    if (what === 'followed') {
      if (init.method === 'PUT') following.add(id)
      else following.delete(id)
      return new Response(null, { status: 204 })
    }
    if (what === 'step' && !init.body) {
      const asked = new URL(url, 'http://test').searchParams
      return json({ ...stepPreview(on, trained, asked.get('to')!, asked.get('from')), ...previewed })
    }
    if (what === 'step') {
      const body = JSON.parse(String(init.body))
      steps.push(body)
      const moved = onStep?.(body)
      return moved instanceof Error ? json({ error: moved.message }, 409) : json(moved)
    }
    return json(answer(skill))
  })
  return { following, steps, trained }
}
