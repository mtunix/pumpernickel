// The tools for the training: the training day and its log, sessions and records, the plans over time and the holidays
// (docs/reference/how-it-counts.md, "How it counts"); what it is set up with is in setup-tools.ts. Their input schemas are
// read off the routes' checks (server/training/*.routes.ts). log_sets and log_climbs, which send a request per set or
// colour, refuse what couldn't be meant (a set's details for a set not done, a colour twice) and check each one's values
// first with the shared rules (setLimits, bandLimits, maxClimbs), so a value the server refuses leaves nothing half
// written.
import * as z from 'zod'
import { bandLimits } from '../shared/training/bands.ts'
import { maxClimbs } from '../shared/training/climbs.ts'
import { maxExerciseName, setLimits } from '../shared/training/rules.ts'
import { ApiError, type Api } from './api.ts'
import { exerciseOf } from './setup-tools.ts'
import { adds, changes, date, equipmentList, exerciseId, id, overwrites, reads, Refusal, removes, type Tool, tool } from './tool.ts'

const day = (date: string) => `/api/days/${encodeURIComponent(date)}`
const planId = id('The plan’s id: a usual plan’s from list_plans, a holiday’s from list_holidays (a holiday’s id is its plan’s).')
const holidayId = id('The holiday’s id (list_holidays).')
const entryId = id('The entry’s id (get_plan).')
const weekday = z.number().int().describe('The weekday: 1 Monday, 2 Tuesday, … 7 Sunday.')
const planned = {
  sets: z.string().describe('The sets planned, as text: "3", or a range "5–6" (done at the lower end; the week counts it).'),
  reps: z
    .string()
    .describe('The reps planned, as text: "12", a range "8–12" (the next-step hint goes by it), seconds "10 s", or anything else ("~10 min", "hold").'),
  notes: z.string().describe('A note shown with the target on Training, e.g. "No harness: slow negatives".'),
  optional: z.boolean().describe('An optional entry: it counts towards the day’s "x of y done" only once done, and not in "+N planned".'),
  minutes: z
    .number()
    .nullable()
    .describe(
      'The minutes of the whole entry (a 120-minute bouldering session), which the activity kcal take instead of the exercise’s minutes per set; null: none.',
    ),
}
const kgRule =
  'Kilograms, always (also when the app shows lb: 1 lb = 0.45359237 kg). The load; for an exercise with bodyweight: true (list_exercises: pull-ups, dips, hangs) the weight added to the body: null or 0 without, negative when assisted.'
const holidayRules =
  'On its dates (both included) the holiday’s own week is the plan everywhere a usual plan would be (Training, the week, the activity kcal); outside them the usual plans go on as if it weren’t there, by themselves from the day after it. Holidays never overlap.'
const apartRule =
  'An exercise a holiday keeps apart (done differently there, e.g. dips without a weight belt) has its sessions on the holiday’s dates go on from each other and earlier kept-apart sessions for "Last time", the next-step hint and the next set; every other session skips them, so the usual progression goes on afterwards from before the holiday. Everything else (weekly sets, records, activity kcal, History) counts them as usual.'
const endedPlanRule =
  'Change the plan of today or a later one, or a holiday not ended: an ended plan is what its days were planned with (the app shows it read-only).'
const addsAgain = 'Each call adds another: after an error without an answer (no answer in time, or not reached), look with get_plan before adding it again.'

/** A set count: "1 set", "3 sets". */
const setsCounted = (count: number) => (count === 1 ? '1 set' : `${count} sets`)
/** Set numbers: "set 1", "sets 1, 2". */
const setsNamed = (numbers: number[]) => `${numbers.length === 1 ? 'set' : 'sets'} ${numbers.join(', ')}`

/** Colours: "colour 3", "colours 3, 5". */
const coloursNamed = (ids: number[]) => `${ids.length === 1 ? 'colour' : 'colours'} ${ids.join(', ')}`

/** An exercise's entry of a day, as get_training_day shows it (undefined: not in it). */
async function entryOf(api: Api, date: string, exerciseId: number) {
  const { entries } = (await api.get(day(date))) as { entries: { exerciseId: number }[] }
  return entries.find((entry) => entry.exerciseId === exerciseId)
}

/** Boulders of one kind in a colour's row (shared/training/climbs.ts isClimbCounts). */
const boulders = z.number().int().min(0).max(maxClimbs).default(0)

/** Reps (or seconds) of a set, as a set may hold them (shared/training/rules.ts isReps). */
const setReps = z.number().int().min(0).max(setLimits.maxReps)
const oneSet = z.strictObject({
  setNumber: z.number().int().describe('Which set: 1 for the first, at most setsDone.'),
  reps: setReps.nullable().optional().describe('Its reps, or the seconds held for an exercise whose measure is seconds (list_exercises).'),
  weightKg: z.number().min(setLimits.minKg).max(setLimits.maxKg).nullable().optional().describe(kgRule),
  easierReps: setReps
    .nullable()
    .optional()
    .describe('The reps (or seconds) of the exercise’s easier variation the set ended with (easier in list_exercises: pistols, then box pistols: 4 + 3).'),
  timedReps: setReps
    .nullable()
    .optional()
    .describe('The reps done within the set’s seconds, for a held exercise that counts them (countsReps in list_exercises).'),
  bands: z
    .array(z.number().int().positive())
    .max(bandLimits.perSet)
    .nullable()
    .optional()
    .describe(
      `The resistance bands used (their ids, list_bands), up to ${bandLimits.perSet}; one used twice is in it twice ([3, 3]), each at most as often as you have it. For an exercise with bands (track bands: instead of kg; weighted_bands: with them).`,
    ),
})

/** A plan entry as GET /api/plan answers it. */
type PlanEntry = { id: number; weekday: number; exerciseId: number; sets: string; reps: string; notes: string; optional: boolean; minutes: number | null }
/** A holiday as GET /api/holidays answers it. */
type Holiday = { id: number; startsOn: string; endsOn: string; note: string }

/** The entry entryId of the plan planId, read now; a Refusal when the plan has none of that id. */
async function entryIn(api: Api, planId: number, entryId: number) {
  const entry = ((await api.get('/api/plan', { plan: planId })) as PlanEntry[]).find((entry) => entry.id === entryId)
  if (!entry) throw new Refusal(`Plan ${planId} has no entry ${entryId}: get_plan lists its entries, with their ids.`)
  return entry
}

export const trainingTools: Tool[] = [
  tool({
    name: 'get_training_day',
    description:
      'A day of training: holiday (the holiday the date lies in, or null) and the entries: the exercises planned that weekday in the plan of the date, in the day’s order, each followed by the one swapped in for it, then the other extras (logged that day though not planned). ' +
      'Each: exerciseId, name, sets and reps planned (text), notes, optional, setsDone, skipped, extra, insteadOf (only on one swapped in: the exerciseId it is done instead of; its sets and reps are what it takes over), details (per done set: setNumber, reps (or seconds), weightKg, easierReps, timedReps, bands), the setting that day, apart (a session its holiday keeps apart), climbs (bouldering: per colour of the gym, list_gyms, its flashes, sends and tries; missing without any), previous ("Last time": the last earlier session with details, to repeat or beat; kept apart on a holiday: the last session kept apart), best (the record before the day), stall (null, or no progress in the last sessions before the day: how many (sessions, 4 or more), since the last progress (since), and whether at least half were RPE 9 or 10 (hard), and whether that is holding what there was while the goal is to lose weight (holding: then it is the aim, no lack of progress); null too when other reps were planned at the last one) and lighterWeek (null, or the lighter week that a hard stall asked for: kg to use, null for none; over: false for its 7 days, then true for a week, with the kg to go back to). ' +
      'An exercise that is a step of a skill the person follows (get_skill) also has skill: id (the skill’s), standing (ready: the last two sessions reached the target, so move on; once: the last one did, once more and it is time; back: twice far below it, better a step back; null: nothing to say), to (the libraryIds of the steps that leads to, of two either one: move_step), upTo (the reps or seconds to reach), goalReached (the goal of that skill was reached in the 21 days before, by itself or by something harder: standing is null then, but for the goal itself, which is back when its last two sessions since were too hard) and next (with the goal itself: the ids of the skills that build on it and are not reached yet). ' +
      'Also the day’s note, its efforts (session RPE 1–10; exerciseId 0 is the one of every exercise without its own) and bodyKg (the 7-day average). Weights are in kg.',
    inputSchema: z.strictObject({ date }),
    annotations: reads,
    run: ({ date }, api) => api.get(day(date)),
  }),
  tool({
    name: 'log_sets',
    description:
      'Logs an exercise’s sets on a day: setsDone is how many sets are done now, in all (3 after the third set; 0 takes them back), and sets notes what each set given held, by its setNumber (1 to setsDone). ' +
      'A set given is noted whole: a field left out is none (so give each set all it held). Sets not given keep what they had; sets taken back (above setsDone) lose theirs. An exercise not planned that day becomes an extra of it. ' +
      'What a set holds goes by the exercise (list_exercises): reps (or seconds), and weightKg, bands or both (track weighted_bands). An assisted exercise’s bands are the help it had: a set without any (and no negative weightKg, which is help too) was done unassisted and counts as its hardest, so ask when nobody said which bands helped. ' +
      'Safe to repeat: the same call again sets the same values. Answers the exercise’s entry of the day, as get_training_day shows it.',
    inputSchema: z
      .strictObject({
        date,
        exerciseId,
        setsDone: z.number().int().min(0).max(setLimits.maxSets).describe('How many sets are done now, in all.'),
        sets: z
          .array(oneSet)
          .optional()
          .describe('What sets held, e.g. [{ "setNumber": 1, "reps": 15 }, { "setNumber": 2, "reps": 13 }]; left out: only the count changes.'),
      })
      .refine(
        ({ setsDone, sets = [] }) =>
          sets.every(({ setNumber }) => setNumber >= 1 && setNumber <= setsDone) && new Set(sets.map(({ setNumber }) => setNumber)).size === sets.length,
        'Each set is one of the sets done: setNumber 1 to setsDone, once each.',
      ),
    annotations: overwrites,
    async run({ date, exerciseId, setsDone, sets = [] }, api) {
      const path = `${day(date)}/exercises/${exerciseId}`
      await api.put(path, { setsDone })
      const done = `Exercise ${exerciseId} on ${date} has ${setsCounted(setsDone)} done now`
      // In order, so that "the sets after it" are those of higher numbers; each sent whole, as the route takes it.
      const ordered = [...sets].sort((a, b) => a.setNumber - b.setNumber)
      const noted: number[] = []
      for (const [index, { setNumber, ...held }] of ordered.entries()) {
        try {
          await api.put(`${path}/sets/${setNumber}`, { reps: null, weightKg: null, easierReps: null, timedReps: null, bands: null, ...held })
        } catch (error) {
          if (!(error instanceof ApiError)) throw error
          const before = noted.length ? `, and ${setsNamed(noted)} ${noted.length === 1 ? 'was' : 'were'} noted` : ''
          const after = index < ordered.length - 1 ? ', nor the sets after it' : ''
          throw new ApiError(
            error.status,
            error.detail,
            `${done}${before}; set ${setNumber} was not (${error.message})${after}. Correct set ${setNumber} and call log_sets again with all the sets: repeating sets the same values, adding nothing.`,
          )
        }
        noted.push(setNumber)
      }
      try {
        return (await entryOf(api, date, exerciseId)) ?? { date, exerciseId, setsDone }
      } catch (error) {
        if (!(error instanceof ApiError)) throw error
        throw new ApiError(error.status, error.detail, `${done}, but the day could not be read back: ${error.message}`)
      }
    },
  }),
  tool({
    name: 'log_climbs',
    description:
      'Notes the boulders climbed in a bouldering session, per colour of the gym (list_gyms), for an exercise whose track is climbs (list_exercises). A colour given is noted whole: flashes (topped at the first try), sends (topped after more than one) and tries (boulders not topped), each counting boulders, not attempts; one left out is 0, and all 0 removes the colour. Colours not given keep what they had. ' +
      'The first boulders log the session as one set, with its planned minutes (so log_sets isn’t needed); log_sets with setsDone 0 takes the session and its boulders back. ' +
      'Safe to repeat: the same call again sets the same values. Answers the exercise’s entry of the day, as get_training_day shows it.',
    inputSchema: z
      .strictObject({
        date,
        exerciseId,
        climbs: z
          .array(
            z.strictObject({
              colourId: id('The colour’s id (list_gyms).'),
              flashes: boulders.describe('Boulders topped at the first try.'),
              sends: boulders.describe('Boulders topped after more than one try.'),
              tries: boulders.describe('Boulders tried but not topped.'),
            }),
          )
          .min(1)
          .describe('What was climbed, e.g. [{ "colourId": 3, "flashes": 4, "sends": 1 }, { "colourId": 5, "tries": 2 }].'),
      })
      .refine(({ climbs }) => new Set(climbs.map(({ colourId }) => colourId)).size === climbs.length, 'Each colour once: its row is noted whole.'),
    annotations: overwrites,
    async run({ date, exerciseId, climbs }, api) {
      const noted: number[] = []
      for (const [index, { colourId, ...counts }] of climbs.entries()) {
        try {
          await api.put(`${day(date)}/exercises/${exerciseId}/climbs/${colourId}`, counts)
        } catch (error) {
          if (!(error instanceof ApiError) || !noted.length) throw error // (nothing written yet: the server's own refusal)
          const after = index < climbs.length - 1 ? ', nor any after it' : ''
          throw new ApiError(
            error.status,
            error.detail,
            `Noted for exercise ${exerciseId} on ${date}: ${coloursNamed(noted)}; colour ${colourId} was not (${error.message})${after}. Correct it and call log_climbs again with all the colours: repeating sets the same values, adding nothing.`,
          )
        }
        noted.push(colourId)
      }
      try {
        return (await entryOf(api, date, exerciseId)) ?? { date, exerciseId, setsDone: 0 } // (all 0, on a day without it)
      } catch (error) {
        if (!(error instanceof ApiError)) throw error
        throw new ApiError(
          error.status,
          error.detail,
          `Noted for exercise ${exerciseId} on ${date}: ${coloursNamed(noted)}, but the day could not be read back: ${error.message}`,
        )
      }
    },
  }),
  tool({
    name: 'skip_exercise',
    description:
      'Skips an exercise planned on a day, on purpose (it then counts neither as done nor as still to do). For one without sets done; unskip_exercise undoes it. Safe to repeat. Answers { skipped: true }.',
    inputSchema: z.strictObject({ date, exerciseId }),
    annotations: changes,
    run: async ({ date, exerciseId }, api) => {
      await api.put(`${day(date)}/exercises/${exerciseId}/skip`, undefined)
      return { skipped: true }
    },
  }),
  tool({
    name: 'unskip_exercise',
    description: 'Undoes skip_exercise: the exercise is planned on that day again. Safe to repeat. Answers { skipped: false }.',
    inputSchema: z.strictObject({ date, exerciseId }),
    annotations: removes,
    run: async ({ date, exerciseId }, api) => {
      await api.delete(`${day(date)}/exercises/${exerciseId}/skip`)
      return { skipped: false }
    },
  }),
  tool({
    name: 'swap_exercise',
    description:
      'Does another exercise instead of a planned one, on one day: the planned one is skipped (its sets logged already stay) and the other is put on the day in its place, with the sets still to do, the reps when both count the same (reps or seconds) and whether it was optional. ' +
      'suggest_swaps says what fits; insteadId is one of yours (add_library_exercises adds one), not planned that day itself. Log it with log_sets. undo_swap takes it back. Safe to repeat. Answers the entry of the one swapped in, as get_training_day shows it.',
    inputSchema: z.strictObject({ date, exerciseId, insteadId: exerciseId.describe('The exercise done instead (list_exercises).') }),
    annotations: changes,
    async run({ date, exerciseId, insteadId }, api) {
      await api.put(`${day(date)}/exercises/${exerciseId}/instead/${insteadId}`, undefined)
      return (await entryOf(api, date, insteadId)) ?? { date, exerciseId: insteadId, insteadOf: exerciseId }
    },
  }),
  tool({
    name: 'undo_swap',
    description:
      'Undoes swap_exercise: the one swapped in goes off the day, and the planned one is to do again. Refused once the one swapped in has sets: unskip_exercise then plans the other again beside it. Safe to repeat. Answers { swapped: false }.',
    inputSchema: z.strictObject({ date, exerciseId, insteadId: exerciseId.describe('The exercise swapped in (its entry’s insteadOf is exerciseId).') }),
    annotations: removes,
    async run({ date, exerciseId, insteadId }, api) {
      await api.delete(`${day(date)}/exercises/${exerciseId}/instead/${insteadId}`)
      return { swapped: false }
    },
  }),
  tool({
    name: 'set_effort',
    description:
      'How hard a day’s training felt: session RPE, a whole number 1 (very easy) to 10 (maximal); null clears it. ' +
      'An exercise with ownEffort: true (list_exercises, e.g. bouldering) has one of its own: give its exerciseId. Every other exercise shares the day’s one: leave exerciseId out. Answers { rpe }.',
    inputSchema: z.strictObject({
      date,
      exerciseId: exerciseId.optional().describe('Only for an exercise with ownEffort: true; left out: the day’s effort of the rest.'),
      rpe: z.number().int().nullable().describe('1 to 10; null clears it.'),
    }),
    annotations: overwrites,
    run: async ({ date, exerciseId = 0, rpe }, api) => {
      const path = `${day(date)}/efforts/${exerciseId}`
      // The route takes any exercise's; one without its own is shown nowhere. (Clearing it stays open.)
      if (rpe !== null && exerciseId !== 0) {
        const { name, ownEffort } = (await exerciseOf(api, exerciseId)).exercise
        if (!ownEffort) throw new Refusal(`${name} has no effort of its own: leave exerciseId out for the day’s, which it shares.`)
      }
      if (rpe === null) await api.delete(path)
      else await api.put(path, { rpe })
      return { rpe }
    },
  }),
  tool({
    name: 'set_day_note',
    description: 'The day’s training note (one per day, shown on Training): replaces it; "" clears it. Answers { note }.',
    inputSchema: z.strictObject({ date, note: z.string() }),
    annotations: overwrites,
    run: async ({ date, note }, api) => {
      await api.put(`${day(date)}/note`, { note })
      return { note }
    },
  }),
  tool({
    name: 'remove_extra',
    description:
      'Takes an exercise out of a day’s log: its sets done that day and what they held go. An extra (logged though not planned, e.g. added by mistake) disappears; a planned one is back to 0 sets. Answers { removed: true }.',
    inputSchema: z.strictObject({ date, exerciseId }),
    annotations: removes,
    run: async ({ date, exerciseId }, api) => {
      await api.delete(`${day(date)}/exercises/${exerciseId}`)
      return { removed: true }
    },
  }),
  tool({
    name: 'list_exercises',
    description:
      'Your exercises, archived ones too (archived: true; they leave the plans and pickers, their sets stay), by id: id, name, used (false: nothing is logged with it yet), groupIds (all the muscle groups it trains, list_muscle_groups), secondaryGroupIds (those of them that only help; the others are its primary ones; get_week says what a set counts for them), measure (what a set’s reps count: reps or seconds), ' +
      'track (what a set notes: sets just the count; amount its reps or seconds; weighted also kg; bands also the bands; weighted_bands kg and bands; climbs the boulders of a bouldering session, one set, per colour of the gym: log_climbs), assisted (with track bands: they help, as in assisted pull-ups, so less band is harder and a set without any the hardest; false: they resist, stronger is harder), easier (an easier variation each set ends with, its reps easierReps; null: none), ' +
      'bodyweight (kg are added to body weight), ownEffort (an effort of its own), timer, setting (a setting kept per day, e.g. a box height), restSeconds (the app’s rest timer after a set; null: the plan’s “3 min rest”, else 120), countsReps (reps counted within a held set’s seconds: timedReps), libraryId (the exercise of the app’s own library it is, e.g. pull-up, whatever its name; null: none), equipment (all it needs; an empty list: nothing; null: not said, then a libraryId’s usual equipment). ' +
      'create_exercise, copy_exercise and add_library_exercises make one, update_exercise changes or archives one, link_exercise links one to the library; deleting one is done in the app (More → Exercises).',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: (_input, api) => api.get('/api/exercises'),
  }),
  tool({
    name: 'create_exercise',
    description:
      'Makes an exercise of yours: its name (unique among yours, archived ones too) and the muscle groups it trains (list_muscle_groups). ' +
      'It starts as the app makes one: a set is logged as a count only (track sets: no reps, kg or bands), it counts as strength training for the activity kcal (3 minutes a set), with no easier variation, timer or setting. ' +
      'An exercise logged another way (reps, seconds, kg, bands): copy_exercise of one logged that way, or update_exercise afterwards. A common one the library has (list_library): add_library_exercises, which sets all of it. ' +
      'A token can’t delete an exercise, only change or archive it (update_exercise), so look first (list_exercises: it may exist already, archived too). ' +
      'On an error nothing was made (a group that is none or not yours, a name you have already): put it right and ask again. ' +
      'A name you have already is refused, so asking again adds no second one. Answers the exercise, as list_exercises shows it.',
    inputSchema: z.strictObject({
      name: z.string().trim().min(1).describe(`Its name, e.g. "Nordic curl negatives" (trimmed, 1–${maxExerciseName} characters).`),
      groupIds: z
        .array(z.number().int().positive())
        .optional()
        .describe('The ids of the muscle groups it trains (list_muscle_groups); left out: none. Each done set counts for each.'),
      secondaryGroupIds: z
        .array(z.number().int().positive())
        .optional()
        .describe(
          'Those of groupIds that only help (triceps in a bench press); at least one of groupIds is not in it. Their sets count fully or as half, as the person chose (get_week). Left out: all are primary.',
        ),
      equipment: equipmentList
        .nullable()
        .optional()
        .describe('All the equipment it needs; an empty list: none. Left out or null: not said (ask, rather than guess).'),
    }),
    annotations: adds,
    run: ({ name, groupIds = [], secondaryGroupIds, equipment }, api) => api.post('/api/exercises', { name, groupIds, secondaryGroupIds, equipment }),
  }),
  tool({
    name: 'copy_exercise',
    description:
      'Makes a new exercise like one of yours under another name: its muscle groups, how a set is logged (track, measure: reps, seconds, kg, bands; assisted: whether the bands help), the easier variation, the activity and its minutes a set, whether its sets show as % of body weight, its own effort, the timer, the rest after a set, what its setting is called, whether it counts reps in the time, the equipment it needs and the library exercise it is linked to. ' +
      'Not its plan entries, sets, setting values or milestones. Pick one logged the way the new one is (Pistols for one-legged squats with reps); change what differs (its groups, an easier variation it lacks) with update_exercise. ' +
      'A name you have already is refused, so asking again adds no second one. Answers the new exercise.',
    inputSchema: z.strictObject({
      exerciseId: exerciseId.describe('The exercise to copy (list_exercises).'),
      name: z.string().describe(`The new exercise’s name (trimmed, 1–${maxExerciseName} characters, unique among yours).`),
    }),
    annotations: adds,
    run: ({ exerciseId, name }, api) => api.post(`/api/exercises/${exerciseId}/copy`, { name }),
  }),
  tool({
    name: 'get_week',
    description:
      'The week (Monday to Sunday) of a date, as Training’s "This week": start, end, and per muscle group (id, name) setsDone (sets done that week) and setsPlanned (sets of required, not skipped entries of each day’s plan, from the date to Sunday, not done yet; from the lower end of "5–6"). ' +
      'secondarySets is how a set counts for a group that only helps in its exercise (secondaryGroupIds in list_exercises), as the person chose (secondarySets in get_training_settings): full (as for a primary one) or half (0.5, so there are numbers like 6.5). ' +
      'The aim is 8–12 sets a group a week. Give today’s date for what is still to come this week: the days before the date given count as over (their planned sets are not counted).',
    inputSchema: z.strictObject({ date }),
    annotations: reads,
    async run({ date }, api) {
      const week = (await api.get(`/api/weeks/${encodeURIComponent(date)}`)) as {
        start: string
        end: string
        groups: unknown
        sources?: { counting?: string }
      }
      // (without the rest of what the app counts them from)
      return { start: week.start, end: week.end, groups: week.groups, secondarySets: week.sources?.counting ?? 'full' }
    },
  }),
  tool({
    name: 'list_muscle_groups',
    description:
      'The muscle groups (id, name) that exercises train (groupIds in list_exercises). Each done set counts for every group of its exercise: fully, or as half for those that only help (secondaryGroupIds) if the person chose so (secondarySets in get_week); the aim is 8–12 sets a group a week (get_week). Groups are made in the app.',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: (_input, api) => api.get('/api/groups'),
  }),
  tool({
    name: 'list_bands',
    description:
      'Your resistance bands, archived ones too: id, name, colour, minKg and maxKg (the pull printed on it, in kg), owned (how many of it you have) and archived. A set’s bands are their ids (log_sets).',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: (_input, api) => api.get('/api/bands'),
  }),
  tool({
    name: 'list_gyms',
    description:
      'The gyms you boulder in, archived ones too: id, name, archived and colours, each with its id, name, swatch (how it looks) and archived. The colours are the gym’s grades, easiest first: harder is later in this list, and only within one gym (never compare two gyms). create_gym and update_gym set them up.',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: (_input, api) => api.get('/api/gyms'),
  }),
  tool({
    name: 'get_sessions',
    description:
      'An exercise’s last 30 sessions with sets done, newest first: date, setsDone, details (per set: setNumber, reps (or seconds), weightKg, easierReps, timedReps, bands), rpe, bodyKg, the setting that day and, for bouldering, climbs (per colour of the gym, list_gyms: colourId, flashes, sends, tries; missing without any).',
    inputSchema: z.strictObject({ exerciseId }),
    annotations: reads,
    run: ({ exerciseId }, api) => api.get(`/api/exercises/${exerciseId}/sessions`),
  }),
  tool({
    name: 'get_records',
    description:
      'Your personal records, per exercise with anything noted (exerciseId, name, steps): the steps its record went up by, oldest first, the last one the record (date, reps, weightKg, bands, …, bodyKg); the newest record first. ' +
      'A set beats another by a harder setting first, then stronger bands (assisted exercises: less help from bands or a negative weightKg, none the best; a weightKg above 0 counts for nothing), then more kg (exercises that don’t log bands alone: more kg before stronger bands), then more reps (or seconds). Sessions on holiday count too, kept apart or not; so do milestones entered in the app.',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: (_input, api) => api.get('/api/records'),
  }),
  tool({
    name: 'list_plans',
    description:
      'Your usual plans over time, oldest first: id, startsOn, endsOn (the day before the next one starts; null: the current one) and note. A plan applies from its start until the next one starts (the first also before it), except on a holiday’s dates (list_holidays). ' +
      'A plan’s week: get_plan. New usual plans are started in the app; only move_step starts one, for the next step of a skill.',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: (_input, api) => api.get('/api/plans'),
  }),
  tool({
    name: 'get_plan',
    description:
      'A plan’s week, a usual plan’s or a holiday’s: its entries by weekday, then in the day’s order, each with id, weekday (1 Monday … 7 Sunday), exerciseId, sets and reps (text), notes, optional, minutes (of the whole entry, or null) and apart (its holiday keeps the exercise apart). ' +
      'The plan of a date: the holiday it lies in (list_holidays), else the usual plan whose dates hold it (list_plans).',
    inputSchema: z.strictObject({ planId }),
    annotations: reads,
    run: ({ planId }, api) => api.get('/api/plan', { plan: planId }),
  }),
  tool({
    name: 'add_plan_entry',
    description:
      'Adds an exercise to a weekday of a plan, at the end of that day. On holiday, add to the holiday’s plan (its id from list_holidays): the usual plan stays as it was. ' +
      `${endedPlanRule} ${addsAgain} Answers the entry.`,
    inputSchema: z.strictObject({
      planId,
      weekday,
      exerciseId,
      sets: planned.sets,
      reps: planned.reps,
      notes: planned.notes.optional().describe(`${planned.notes.description} Left out: none.`),
      optional: planned.optional.optional().describe(`${planned.optional.description} Left out: no.`),
      minutes: planned.minutes.optional().describe(`${planned.minutes.description} Left out: none.`),
    }),
    annotations: adds,
    run: (input, api) => api.post('/api/plan', { notes: '', optional: false, ...input }),
  }),
  tool({
    name: 'update_plan_entry',
    description:
      'Changes an entry of a plan (its id and plan from get_plan): only the fields given change. Moved to another weekday, it goes to the end of that day. ' +
      `On holiday, change the holiday’s entries, not the usual plan’s. ${endedPlanRule} Answers the entry.`,
    inputSchema: z.strictObject({
      planId,
      entryId,
      weekday: weekday.optional(),
      exerciseId: exerciseId.optional(),
      sets: planned.sets.optional(),
      reps: planned.reps.optional(),
      notes: planned.notes.optional(),
      optional: planned.optional.optional(),
      minutes: planned.minutes.optional(),
    }),
    annotations: overwrites,
    async run({ planId, entryId, ...changed }, api) {
      // The route takes the whole entry (its minutes left out stay): the rest as the entry has them now, read from the
      // plan named, so a holiday's entry is never the usual plan's. One deleted since the read: the route's 404.
      const { weekday, exerciseId, sets, reps, notes, optional } = await entryIn(api, planId, entryId)
      return api.put(`/api/plan/${entryId}`, { weekday, exerciseId, sets, reps, notes, optional, ...changed })
    },
  }),
  tool({
    name: 'delete_plan_entry',
    description: `Takes an entry out of a plan (its id and plan from get_plan); the sets logged stay. ${endedPlanRule} Answers { deleted: true }.`,
    inputSchema: z.strictObject({ planId, entryId }),
    annotations: removes,
    async run({ planId, entryId }, api) {
      await entryIn(api, planId, entryId)
      await api.delete(`/api/plan/${entryId}`)
      return { deleted: true }
    },
  }),
  tool({
    name: 'order_plan_day',
    description:
      'Orders the entries of a weekday of a plan, as Training lists them: entryIds are every entry of that day (get_plan), each once, first to last. Answers { entryIds }.',
    inputSchema: z.strictObject({ planId, weekday, entryIds: z.array(z.number().int().positive()).describe('The day’s entry ids, first to last.') }),
    annotations: overwrites,
    run: async ({ planId, weekday, entryIds }, api) => {
      await api.put(`/api/plans/${planId}/days/${weekday}/order`, { entryIds })
      return { entryIds }
    },
  }),
  tool({
    name: 'list_holidays',
    description: `Your holidays, by start: id (its plan’s id: get_plan shows its week), startsOn, endsOn (both included), note, apart (the ids of the exercises it keeps apart) and equipment (what there is; null: what the person usually has, equipment in get_training_settings). ${holidayRules}`,
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: (_input, api) => api.get('/api/holidays'),
  }),
  tool({
    name: 'create_holiday',
    description:
      `Plans a holiday (a time away with other kit) from startsOn to endsOn, with an optional note (where). ${holidayRules} ` +
      'Its week starts as a copy of the usual plan in force on its first day: change only what differs with add_plan_entry, update_plan_entry and delete_plan_entry (planId: the holiday’s id), and keep_apart what is done differently there. An exercise that needs equipment missing there (list_exercises) is swapped with update_plan_entry (its exerciseId, with minutes null, and other reps when one counts reps and the other seconds): suggest_swaps, with a date of the holiday, says for which. ' +
      'Its days may be past ones (the days already logged then follow it). One overlapping another is refused, so asking again changes nothing. Answers the holiday.',
    inputSchema: z.strictObject({
      startsOn: date.describe('Its first day, YYYY-MM-DD.'),
      endsOn: date.describe('Its last day, YYYY-MM-DD (included).'),
      note: z.string().optional().describe('Where, or why; left out: none.'),
      equipment: equipmentList.nullable().optional().describe('What there is there; an empty list: nothing. Left out or null: what the person usually has.'),
    }),
    annotations: adds,
    run: (input, api) => api.post('/api/holidays', input),
  }),
  tool({
    name: 'update_holiday',
    description:
      'Changes a holiday’s dates, note or equipment: only the fields given change. Any days, past ones too, also of a holiday that has ended (back early: move its end; noted late: move its start back). ' +
      'Moving its dates re-plans those days: the days it leaves follow the usual plan again, and its kept-apart sessions there count as usual again (in the usual progression). Move an ended holiday’s dates only when the person asks for it. Answers the holiday.',
    inputSchema: z.strictObject({
      holidayId,
      startsOn: date.optional().describe('Its first day, YYYY-MM-DD.'),
      endsOn: date.optional().describe('Its last day, YYYY-MM-DD (included).'),
      note: z.string().optional(),
      equipment: equipmentList.nullable().optional().describe('What there is there, the whole list; null: what the person usually has.'),
    }),
    annotations: overwrites,
    async run({ holidayId, ...changed }, api) {
      // The route takes the whole holiday: the rest as it is now.
      const holiday = ((await api.get('/api/holidays')) as Holiday[]).find((holiday) => holiday.id === holidayId)
      if (!holiday) throw new Refusal(`There is no holiday ${holidayId}: list_holidays lists them, with their ids.`)
      const { startsOn, endsOn, note } = holiday
      return api.put(`/api/holidays/${holidayId}`, { startsOn, endsOn, note, ...changed })
    },
  }),
  tool({
    name: 'delete_holiday',
    description:
      'Deletes a holiday that has not ended (its last day included). Its days follow the usual plan again, and the sessions it kept apart count as usual again. ' +
      'An ended holiday is refused, and stays: its days were planned with it, and its kept-apart sessions depend on it. Never move an ended holiday’s dates to delete it; ask the person. Answers { deleted: true }.',
    inputSchema: z.strictObject({ holidayId }),
    annotations: removes,
    run: async ({ holidayId }, api) => {
      await api.delete(`/api/holidays/${holidayId}`)
      return { deleted: true }
    },
  }),
  tool({
    name: 'keep_apart',
    description:
      `Whether a holiday keeps an exercise apart from its usual progression (apart: true) or no longer (false); also an archived exercise, or one no longer in its week. ${apartRule} ` +
      'Worked out from the holiday’s dates each time: sessions logged before it was switched on follow it too. Safe to repeat. Answers { apart }.',
    inputSchema: z.strictObject({ holidayId, exerciseId, apart: z.boolean().describe('true: kept apart; false: counts as usual.') }),
    annotations: overwrites,
    run: async ({ holidayId, exerciseId, apart }, api) => {
      const path = `/api/holidays/${holidayId}/apart/${exerciseId}`
      if (apart) await api.put(path, undefined)
      else await api.delete(path)
      return { apart }
    },
  }),
]
