// The tools for the skills (docs/reference/how-it-counts.md, "Skills"): how far the person is in each, following one, and
// moving to another step in the plan. The server names the steps by their library ids; the answers here add their names,
// in the language of the person's settings, and what an amount counts.
import * as z from 'zod'
import type { NeedAnswer, SkillDetail, SkillSummary, StepAnswer, StepMoved } from '../shared/training/skills/answers.ts'
import type { ReachedBy } from '../shared/training/skills/reached.ts'
import { buildsOn, opens, previousOf, skillOf } from '../shared/training/skills/graph.ts'
import { localStarter } from '../shared/training/starter/localized.ts'
import type { Api } from './api.ts'
import { settingsOf } from './setup-tools.ts'
import { overwrites, reads, tool } from './tool.ts'

const skillId = z.string().describe('The skill’s id, e.g. "front-lever" (list_skills).')
const step = (what: string) => z.string().describe(`${what}, by its libraryId (get_skill), e.g. "advanced-tuck-front-lever".`)

/** A library exercise with its name; its id for one that only a newer server knows. */
const named = (libraryId: string) => ({ libraryId, name: libraryEntry(libraryId)?.name ?? libraryId })
const libraryEntry = (libraryId: string) => localStarter().exercises.find(({ id }) => id === libraryId)

/** A target, with what its amount counts. */
const targetOf = ({ exercise, target }: Pick<StepAnswer | NeedAnswer, 'exercise' | 'target'>) => {
  const { measure = 'reps', perSide } = libraryEntry(exercise) ?? {}
  return { ...target, measure, ...(perSide && { perSide }) }
}

function summaryOf({ id, followed, step, level, levels, done }: SkillSummary) {
  const skill = skillOf(id)
  const tree = skill && { group: skill.group, buildsOn: buildsOn(skill).map(({ id }) => id), opens: opens(skill).map(({ id }) => id) }
  return { id, name: named(skill?.goal ?? id).name, ...tree, straightArm: !!skill?.straightArm, followed, step: named(step), level, levels, done }
}

/** By what a goal was reached, with the name of that exercise or skill. */
function reachedByOf(by: ReachedBy) {
  if ('skill' in by) return { date: by.date, skillId: by.skill, name: named(skillOf(by.skill)?.goal ?? by.skill).name }
  const { exercise, ...sets } = by
  return { ...named(exercise), ...sets }
}

/** Reads a route after the settings, whose language the names are then in. */
async function inTheirLanguage<T>(api: Api, path: string) {
  await settingsOf(api)
  return (await api.get(path)) as T
}

const pathOf = (skillId: string) => `/api/skills/${encodeURIComponent(skillId)}`

export const skillTools = [
  tool({
    name: 'list_skills',
    description:
      'The skills one can follow, each a goal (the front lever, the handstand push-up) with the steps on the way to it: id, name, group (legs, push, pull, core), buildsOn (ids of the skills whose goal usually comes first) and opens (ids of those it comes first for: what to go on to once it is done), straightArm (held with straight arms, hard on elbows and shoulders), followed, step (the one the person is on: libraryId, name) at level of levels, and done (the goal is reached). ' +
      'Where they are is worked out from the log and the plan each time. A followed skill’s step says in get_training_day when it is time for the next.',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: async (_input, api) => (await inTheirLanguage<SkillSummary[]>(api, '/api/skills')).map(summaryOf),
  }),
  tool({
    name: 'get_skill',
    description:
      'One skill as list_skills shows it, followed or not, with reachedBy, needs and steps. reachedBy: null while the goal is open or its own sets without kg reached it, else what did: sets of it with kg added or of a harder exercise (libraryId, name, date, amounts per set, weighted: with kg added), or a harder skill that needs it (skillId, name, date). needs: what usually comes first (libraryId, name, target, met, and before: the step it is asked for, null: the whole skill); they block nothing. ' +
      'steps, from easy to hard: libraryId, name, target (sets of amount reps or seconds (measure), for one side with perSide; lowering: seconds down per rep), level (two of one level are to choose from), after (the steps it comes after, one of them is enough), ' +
      'state (reached: the target in two sessions in a row; training: in the plan; passed: a later step is; open), exerciseId (yours that is it; null: none yet), tracked (false: it logs something else than the target counts, so it can’t be judged), planned (its weekdays, 1 Monday to 7) and best (the session nearest the target, its amounts per set). ' +
      'The targets are usual values of coaches, not measured ones.',
    inputSchema: z.strictObject({ skillId }),
    annotations: reads,
    async run({ skillId }, api) {
      const skill = await inTheirLanguage<SkillDetail>(api, pathOf(skillId))
      const known = skillOf(skill.id)
      return {
        ...summaryOf(skill),
        reachedBy: skill.reachedBy && reachedByOf(skill.reachedBy),
        needs: skill.needs.map((need) => ({ ...named(need.exercise), target: targetOf(need), met: need.met, before: need.before && named(need.before) })),
        steps: skill.steps.map(({ exercise, target, level, state, exerciseId, tracked, planned, best }) => ({
          ...named(exercise),
          target: targetOf({ exercise, target }),
          level,
          after: known ? previousOf(known, exercise) : [],
          state,
          exerciseId,
          tracked,
          planned,
          best,
        })),
        // (without the line the app draws: get_sessions has every session)
      }
    },
  }),
  tool({
    name: 'follow_skill',
    description:
      'Follows a skill (follow: true) or no longer (false). Following only makes the app say when it is time for the next step, or better a step back: neither the plan nor the log changes; move_step puts a step in the plan. ' +
      'Before following a straightArm one, say so: at most 2–3 sessions a week, stop when elbows or shoulders hurt, and rather go back a step than push through. Safe to repeat. Answers { followed }.',
    inputSchema: z.strictObject({ skillId, follow: z.boolean().default(true).describe('false: stop following it.') }),
    annotations: overwrites,
    async run({ skillId, follow }, api) {
      const path = `${pathOf(skillId)}/followed`
      if (follow) await api.put(path, undefined)
      else await api.delete(path)
      return { followed: follow }
    },
  }),
  tool({
    name: 'move_step',
    description:
      'Moves the usual plan to another step of a skill, up or back: with from, the step to takes its place on every weekday it is planned (sets, notes and order stay, the reps become the new step’s); with weekdays, for a step that isn’t in the plan yet, it goes at the end of these days. ' +
      'It starts today, or tomorrow when the old step is done or skipped today, in a new plan from that day until the next one starts (a plan that starts that very day is changed itself), so past days keep what they had; later plans are changed too. The step’s exercise is made yours if it isn’t. ' +
      'Move only when the person says so: get_training_day’s skill says when it is time, they decide. A holiday’s own week stays (update_plan_entry changes it). Safe to repeat; moving the other way takes it back. ' +
      'Answers step (libraryId, name), exerciseId (yours for it), planId (the plan it is in now: get_plan), startsOn, and holidayUntil (the last day of the holiday it starts in; null: none).',
    inputSchema: z
      .strictObject({
        skillId,
        to: step('The step to go to'),
        from: step('The step it takes the place of').optional(),
        weekdays: z.array(z.number().int().min(1).max(7)).min(1).optional().describe('Instead of from: the weekdays to put it on, 1 Monday to 7 Sunday.'),
      })
      .refine(({ from, weekdays }) => (from === undefined) !== (weekdays === undefined), 'Give either from or weekdays.'),
    annotations: overwrites,
    async run({ skillId, ...move }, api) {
      await settingsOf(api)
      const moved = (await api.post(`${pathOf(skillId)}/step`, move)) as StepMoved
      return { step: named(move.to), ...moved }
    },
  }),
]
