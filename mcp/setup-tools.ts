// The tools for what training is set up with: the exercise library with its how-tos and swaps, an exercise changed or
// linked to it, the gyms, the training settings, and the weekly check-in. The library is the app's own data and rules
// (shared/training/), not a route's: a tool reads it here and asks the server only what is the person's (their
// exercises, language, equipment, day), so it answers what the app shows. Its names are in the language of the
// person's settings, as the server names what add_library_exercises adds.
import * as z from 'zod'
import { currentLocale, isLanguageSetting, languageOf, localeFromLanguages, setLocaleSource } from '../shared/locale.ts'
import { gymLimits, type Gym, swatches } from '../shared/training/climbs.ts'
import { families, variationsOf } from '../shared/training/library/families.ts'
import { restLimits, restTimers } from '../shared/training/rest.ts'
import { maxExerciseName, tracks } from '../shared/training/rules.ts'
import { type Equipment, fits } from '../shared/training/starter/equipment.ts'
import { neededBy } from '../shared/training/starter/exercises.ts'
import { localStarter, standardGroup } from '../shared/training/starter/localized.ts'
import { libraryFinds, libraryMatch } from '../shared/training/starter/match.ts'
import { type SwapExercise, swapsFor } from '../shared/training/swaps.ts'
import type { Api } from './api.ts'
import { adds, changes, date, equipmentList, exerciseId, id, overwrites, reads, Refusal, tool } from './tool.ts'

/** An exercise of the person's, as GET /api/exercises answers it (what the tools here read of it). */
type Exercise = SwapExercise & { measure: 'reps' | 'seconds'; ownEffort: boolean }
/** The settings of GET /api/settings that are about training (the others are how the app looks). */
type TrainingSettings = { equipment: Equipment[] | null; restTimer: string; secondarySets: string }

const exercisesOf = async (api: Api) => (await api.get('/api/exercises')) as Exercise[]
const trainingSettings = ({ equipment, restTimer, secondarySets }: TrainingSettings) => ({ equipment, restTimer, secondarySets })

/** One of the person's exercises, with all of them; a Refusal for none. */
export async function exerciseOf(api: Api, exerciseId: number) {
  const exercises = await exercisesOf(api)
  const exercise = exercises.find(({ id }) => id === exerciseId)
  if (!exercise) throw new Refusal(`There is no exercise ${exerciseId}: list_exercises lists them, with their ids.`)
  return { exercise, exercises }
}

/** The person's settings; the library is in their language from then on (automatic: English, as the server answers a program). */
async function settingsOf(api: Api) {
  const settings = (await api.get('/api/settings')) as TrainingSettings & { language?: unknown }
  const { language } = settings
  const locale = isLanguageSetting(language) && language !== 'auto' ? language : localeFromLanguages([])
  setLocaleSource(() => locale)
  return settings
}

/** The library exercise of an id, in the person's language; a Refusal for none. */
function libraryExercise(libraryId: string) {
  const exercise = localStarter().exercises.find(({ id }) => id === libraryId)
  if (!exercise) throw new Refusal(`The library has no exercise "${libraryId}": list_library finds them, with their ids.`)
  return exercise
}

/** Which of the person's a library exercise is: the one linked to it (not archived first), else one unlinked of its name; null: none. */
function yoursAs(own: readonly Exercise[], libraryId: string) {
  const byUse = own.toSorted((a, b) => Number(a.archived) - Number(b.archived))
  const linked = byUse.find((exercise) => exercise.libraryId === libraryId)
  const yours = linked ?? byUse.find((exercise) => !exercise.libraryId && libraryMatch(exercise.name) === libraryId)
  return yours ? { exerciseId: yours.id, name: yours.name, linked: !!linked } : null
}

/** How a library exercise is done, in the person's language (each language's texts are loaded when first asked for). */
async function howToOf(libraryId: string) {
  const { howTo } =
    languageOf(currentLocale()) === 'de' ? await import('../shared/training/library/how-to.de.ts') : await import('../shared/training/library/how-to.en.ts')
  return (howTo as Record<string, string>)[libraryId]
}

const libraryId = z.string().describe('The library exercise’s id, e.g. "pike-push-up" (list_library).')
const libraryLanguage =
  'Names and texts are in the language set in the app (More → Settings); with it on automatic, in English. Searches know the names in every language.'

const timer = z
  .strictObject({
    work: z.number().nullable().describe('Seconds of a hold; null: counts up until it is stopped (max holds).'),
    reps: z.number().describe('Holds a set.'),
    restRep: z.number().describe('Seconds between holds.'),
    restSet: z.number().describe('Seconds after a set.'),
  })
  .describe('Its hang or hold timer; null: it goes by the planned reps ("10 s, 3 min rest").')
const setting = z
  .strictObject({
    name: z.string().describe('What is set, e.g. "Box height".'),
    unit: z.string().describe('Its unit, e.g. "cm"; may be empty.'),
    harder: z.enum(['less', 'more']).describe('Whether less or more of it is harder.'),
    step: z.number().nullable().optional().describe('The usual step.'),
  })
  .describe('A setting kept per day that makes it harder or easier.')

export const setupTools = [
  tool({
    name: 'list_library',
    description:
      'The app’s library of common exercises, to look one up, add one (add_library_exercises) or link one of yours to it (link_exercise). ' +
      'Each: id, name, primary and secondary (the muscles it is done for, and those that only help), needs (all the equipment it takes; empty: none), measure (reps or seconds), track (what a set notes) and yours (which of your exercises it is: linked, or not linked but of its name; null: none). ' +
      `found is how many match, of which at most limit are listed. ${libraryLanguage}`,
    inputSchema: z.strictObject({
      query: z.string().optional().describe('Only those with a name or another name of theirs that has every word, e.g. "military press", "Klimmzug".'),
      muscleGroup: z.string().optional().describe('Only those done for this muscle group, by its standard name, e.g. "Hamstrings".'),
      equipment: equipmentList.optional().describe('Only those that need nothing but this; an empty list: no equipment.'),
      limit: z.number().int().min(1).max(200).default(40),
    }),
    annotations: reads,
    async run({ query, muscleGroup, equipment, limit }, api) {
      await settingsOf(api)
      const own = await exercisesOf(api)
      const { exercises, groups } = localStarter()
      const group = muscleGroup === undefined ? undefined : groups[standardGroup(muscleGroup)]
      if (muscleGroup !== undefined && !group) throw new Refusal(`The library has no muscle group "${muscleGroup}": it has ${groups.join(', ')}.`)
      const found = exercises.filter(
        (exercise) =>
          (!query?.trim() || libraryFinds(exercise, query)) && (!group || exercise.primary.includes(group)) && (!equipment || fits(exercise.needs, equipment)),
      )
      return {
        found: found.length,
        exercises: found.slice(0, limit).map(({ id, name, primary, secondary, needs, measure = 'reps', track }) => ({
          id,
          name,
          primary,
          secondary,
          needs,
          measure,
          track,
          yours: yoursAs(own, id),
        })),
      }
    },
  }),
  tool({
    name: 'get_library_exercise',
    description:
      'One library exercise as list_library shows it, with its other names (aliases), howTo (how to set up, the movement, the usual mistake), whether its number counts one side (perSide), whether kg are added to body weight (bodyweight), whether its bands help (assisted), and easier and harder (id and name of the next variation; null: none). ' +
      libraryLanguage,
    inputSchema: z.strictObject({ libraryId }),
    annotations: reads,
    async run({ libraryId }, api) {
      await settingsOf(api)
      const { id, name, aliases = [], primary, secondary, needs, measure = 'reps', track, assisted, bodyweight, perSide } = libraryExercise(libraryId)
      const { easier, harder } = variationsOf(id)
      const variation = (id: string | undefined) => (id ? { id, name: libraryExercise(id).name } : null)
      return {
        id,
        name,
        aliases,
        primary,
        secondary,
        needs,
        measure,
        track,
        assisted: !!assisted,
        bodyweight: !!bodyweight,
        perSide: !!perSide,
        howTo: await howToOf(id),
        easier: variation(easier),
        harder: variation(harder),
        yours: yoursAs(await exercisesOf(api), id),
      }
    },
  }),
  tool({
    name: 'add_library_exercises',
    description:
      'Makes library exercises yours, each with its muscle groups (made if you lack them), how a set is logged, its equipment, activity kcal and the link to the library. One you have already, linked under whatever name, stays as it is, so asking again adds no second one. ' +
      'Answers exercises (yours for them, as list_exercises shows them) and notLinked: those not added, as you have one of that name linked to nothing (link_exercise links it).',
    inputSchema: z.strictObject({ libraryIds: z.array(libraryId).min(1).max(50) }),
    annotations: changes,
    async run({ libraryIds }, api) {
      await settingsOf(api)
      libraryIds.forEach(libraryExercise)
      await api.post('/api/setup/starter', { exercises: libraryIds })
      const own = await exercisesOf(api)
      return {
        exercises: own.filter((exercise) => exercise.libraryId && libraryIds.includes(exercise.libraryId)),
        notLinked: [...new Set(libraryIds)].flatMap((libraryId) => {
          const yours = yoursAs(own, libraryId)
          return yours && !yours.linked ? [{ libraryId, exerciseId: yours.exerciseId, name: yours.name }] : []
        }),
      }
    },
  }),
  tool({
    name: 'suggest_swaps',
    description:
      'What can stand in for an exercise on a day with the equipment that is there, the best first, as the app’s Swap offers it: for the same main muscles, needing only what is there, not on that day already. What is there: equipment if given, else the holiday’s the date lies in, else what the person usually has (null: everything). ' +
      'Each: exerciseId (one of yours) or libraryId (one to add first: add_library_exercises), name, needs (null: not said, so it may not fit) and measure (reps or seconds). It changes nothing. ' +
      'To swap on one day: skip_exercise the planned one, then log the other with log_sets once it is done (it becomes an extra). In a holiday’s week: update_plan_entry with the other exerciseId, minutes null, and other reps when the measure differs.',
    inputSchema: z.strictObject({
      exerciseId,
      date,
      equipment: equipmentList.optional().describe('What is there, instead of what the app knows; an empty list: nothing.'),
      limit: z.number().int().min(1).max(50).default(8),
    }),
    annotations: reads,
    async run({ exerciseId, date, equipment, limit }, api) {
      const { exercise, exercises } = await exerciseOf(api, exerciseId)
      const settings = await settingsOf(api)
      const groups = (await api.get('/api/groups')) as { id: number; name: string }[]
      const day = (await api.get(`/api/days/${encodeURIComponent(date)}`)) as {
        holiday: { equipment?: Equipment[] | null } | null
        entries: { exerciseId: number }[]
      }
      const have = equipment ?? day.holiday?.equipment ?? settings.equipment ?? null
      const library = localStarter().exercises
      const swaps = swapsFor(exercise, { own: exercises, groups, library, have, onDay: day.entries.map((entry) => entry.exerciseId), families })
      return {
        exercise: { id: exercise.id, name: exercise.name, needs: neededBy(exercise), measure: exercise.measure },
        equipment: have,
        swaps: swaps.slice(0, limit).map(({ id, libraryId, name, needs }) => ({
          ...(id === undefined ? { libraryId } : { exerciseId: id }),
          name,
          needs,
          measure: (id === undefined ? library.find((one) => one.id === libraryId) : exercises.find((one) => one.id === id))?.measure ?? 'reps',
        })),
      }
    },
  }),
  tool({
    name: 'update_exercise',
    description:
      'Changes one of your exercises: only the fields given change; its logged sets, plan entries and link to the library stay. ' +
      'track, measure, assisted and countsReps decide how every set of it, past ones too, is logged, read and ranked, and a setting removed (null) takes its level-ups out of the milestones until it is set again (its values stay): change those only when the person asks for it. ' +
      'archived true takes it out of the pickers and of the plans of today and later (its sets stay); false restores it, but not its plan entries. A token can’t delete one. Answers the exercise, as list_exercises shows it.',
    inputSchema: z.strictObject({
      exerciseId,
      name: z.string().optional().describe(`Trimmed, 1–${maxExerciseName} characters, unique among yours.`),
      groupIds: z.array(z.number().int().positive()).optional().describe('All the muscle groups it trains, the whole list (list_muscle_groups).'),
      secondaryGroupIds: z
        .array(z.number().int().positive())
        .optional()
        .describe('Those of its groups that only help, the whole list; at least one group is not in it. Left out: those that stay keep what they are.'),
      equipment: equipmentList.nullable().optional().describe('All it needs, the whole list; an empty list: nothing; null: not said.'),
      restSeconds: z.number().nullable().optional().describe(`The rest after a set, ${restLimits.min}–${restLimits.max} seconds; null: the plan’s, else 120.`),
      measure: z.enum(['reps', 'seconds']).optional().describe('What a set’s number counts.'),
      track: z.enum(tracks).optional().describe('What a set notes (list_exercises).'),
      assisted: z.boolean().optional().describe('Whether its bands help.'),
      easier: z.string().nullable().optional().describe('The easier variation a set may end with; null: none.'),
      bodyweight: z.boolean().optional().describe('Whether kg are added to body weight.'),
      ownEffort: z.boolean().optional().describe('Whether it has an effort (RPE) of its own.'),
      countsReps: z.boolean().optional().describe('Whether reps are counted within a held set’s seconds.'),
      timer: timer.nullable().optional(),
      setting: setting.nullable().optional(),
      archived: z.boolean().optional(),
    }),
    annotations: overwrites,
    async run({ exerciseId, ...fields }, api) {
      if (Object.values(fields).every((value) => value === undefined)) throw new Refusal('Give at least one field to change.')
      const { exercise } = await exerciseOf(api, exerciseId)
      const { name, groupIds, measure, archived } = exercise
      // What the route needs every time, as it is now; the rest is left out unless given, and stays.
      const change = { name, groupIds, measure, archived, ...fields }
      const helping = fields.secondaryGroupIds
      // (the route would put such a list right by itself, and so change something other than asked)
      if (helping?.length && (!helping.every((id) => change.groupIds.includes(id)) || change.groupIds.every((id) => helping.includes(id))))
        throw new Refusal(`secondaryGroupIds are some of its groups (${change.groupIds.join(', ') || 'it has none'}), but not all of them.`)
      return api.put(`/api/exercises/${exerciseId}`, change)
    },
  }),
  tool({
    name: 'link_exercise',
    description:
      'Says which library exercise one of yours is (list_library), or that it is none (null). The link gives it the how-to, the next harder variation and better swaps; its name, muscles, logging and sets stay. ' +
      'Equipment not said is filled in from the library, and goes with the link again unless it was changed. Link only what is the same exercise: ask when it isn’t clear. Answers the exercise.',
    inputSchema: z.strictObject({ exerciseId, libraryId: libraryId.nullable() }),
    annotations: overwrites,
    run: ({ exerciseId, libraryId }, api) => api.put(`/api/exercises/${exerciseId}/library`, { libraryId }),
  }),
  tool({
    name: 'create_gym',
    description:
      `Adds a gym you boulder in with the colours it marks its boulders with, easiest first: 1–${gymLimits.maxColours}, each with its name and how it looks (swatch). Their order is what "harder" goes by, so ask for it rather than guess. ` +
      'Look first (list_gyms): a gym can’t be deleted, only archived, and a name you have already is refused. Answers the gym with its ids.',
    inputSchema: z.strictObject({
      name: z.string(),
      colours: z.array(z.strictObject({ name: z.string(), swatch: z.enum(swatches) })).describe('Easiest first.'),
    }),
    annotations: adds,
    run: (gym, api) => api.post('/api/gyms', gym),
  }),
  tool({
    name: 'update_gym',
    description:
      'Changes a gym: only the fields given change. colours is the whole list in its new order, easiest first: each colour it has by its id (list_gyms), with what changes of it, and a new one without an id, with name and swatch. ' +
      'A colour is never deleted, only archived (archived true: no longer in the gym; its boulders stay); a new order changes what counts as harder in past sessions too. Answers the gym.',
    inputSchema: z.strictObject({
      gymId: id('The gym’s id (list_gyms).'),
      name: z.string().optional(),
      archived: z.boolean().optional(),
      colours: z
        .array(
          z.strictObject({
            id: z.number().int().positive().optional().describe('A colour the gym has; left out: a new one.'),
            name: z.string().optional(),
            swatch: z.enum(swatches).optional(),
            archived: z.boolean().optional(),
          }),
        )
        .optional()
        .describe('The whole list, easiest first.'),
    }),
    annotations: overwrites,
    async run({ gymId, name, archived, colours }, api) {
      const gym = ((await api.get('/api/gyms')) as Gym[]).find(({ id }) => id === gymId)
      if (!gym) throw new Refusal(`There is no gym ${gymId}: list_gyms lists them, with their ids.`)
      const left = colours ? gym.colours.filter(({ id }) => !colours.some((colour) => colour.id === id)) : []
      if (left.length)
        throw new Refusal(`colours is the whole list, and these are missing: ${left.map(({ id, name }) => `${name} (${id})`).join(', ')}. Archive one instead.`)
      const whole = colours?.map((colour) => {
        const now = gym.colours.find(({ id }) => id === colour.id)
        if (colour.id !== undefined && !now) throw new Refusal(`Gym ${gymId} has no colour ${colour.id}.`)
        const { name = now?.name, swatch = now?.swatch, archived = now?.archived ?? false } = colour
        if (name === undefined || swatch === undefined) throw new Refusal('A new colour needs a name and a swatch.')
        return { ...(now && { id: now.id }), name, swatch, archived }
      })
      return api.put(`/api/gyms/${gymId}`, { name: name ?? gym.name, archived: archived ?? gym.archived, colours: whole ?? gym.colours })
    },
  }),
  tool({
    name: 'get_training_settings',
    description:
      'The training settings: equipment (what the person usually has; null: everything), restTimer (after a logged set in the app: off, silent or sound) and secondarySets (how a set counts for a muscle group that only helps: full or half).',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: async (_input, api) => trainingSettings((await api.get('/api/settings')) as TrainingSettings),
  }),
  tool({
    name: 'update_training_settings',
    description:
      'Changes the training settings (get_training_settings): only those given change. secondarySets counts every week anew, past ones too (setting it back restores them). A holiday’s own equipment is update_holiday’s. Answers the settings.',
    inputSchema: z.strictObject({
      equipment: equipmentList.nullable().optional().describe('What the person usually has, the whole list; an empty list: nothing; null: everything.'),
      restTimer: z.enum(restTimers).optional(),
      secondarySets: z.enum(['full', 'half']).optional(),
    }),
    annotations: overwrites,
    run: async (settings, api) => trainingSettings((await api.put('/api/settings', settings)) as TrainingSettings),
  }),
  tool({
    name: 'get_check_in',
    description:
      'The weekly check-in: the week (Monday to Sunday) before the week of the date. week (the food diary’s averages against the target), weight (the average at its end, kg, and its change), goal and goalWeight, adaptive (the energy expenditure worked out from intake and weight), supplements, and training: ' +
      'days done and planned, groups (sets per muscle group), bests (new records), stalled (exercises without progress, how many sessions) and whether a lift got weaker; null: neither sets nor a plan that week. While the goal is to lose weight, a lift that holds is doing what it should.',
    inputSchema: z.strictObject({ date }),
    annotations: reads,
    run: ({ date }, api) => api.get(`/api/check-in/${encodeURIComponent(date)}`),
  }),
]
