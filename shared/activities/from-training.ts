// "From training" as a pure function: the date's done sets of exercises that count as an activity → minutes per
// activity (done sets × minutes per set, or the minutes set by hand for that date) → kcal at the current weight.
// And "Planned" (today only): what the day's plan still has to come, as an estimate the target counts until it is
// logged. The server (activities.ts) and the offline overlay (client/offline/writes.ts) both work them out here.
import { activityKcal } from '../energy.ts'
import { setRange } from '../training/rules.ts'

/** An exercise whose sets count as an activity, with the date's sets. */
export type TrainingSource = {
  exerciseId: number
  name: string
  code: string // Compendium code
  minutesPerSet: number // incl. rest
  setsDone: number
  skipped: boolean
  // Its entry in the date's plan on that weekday (null: not planned that day; missing in copies of older versions):
  // the planned sets as text ("5–6"), the minutes it takes in all (null: sets × minutesPerSet), optional or not. insteadOf:
  // no entry of its own, but what it takes over from the exercise it was swapped in for (training/instead.ts).
  plan?: { sets: string; minutes: number | null; optional: boolean; insteadOf?: number } | null
}

/** What "From training" of a date is worked out from. */
export type TrainingInputs = {
  sources: TrainingSource[] // every exercise that counts as an activity (so one done offline can be added), by id
  overrides: { code: string; minutes: number }[] // minutes set by hand for this date
  codes: Record<string, { description: string; met: number }> // the Compendium entries of the codes above
  planned?: boolean // the date is today (the server's): what its plan still has to come counts as Planned
}

/**
 * Minutes of one set of a source: the plan entry's minutes spread over the lower end of its planned sets (bouldering
 * planned as 1 × 165 min: 165 a set), else the exercise's minutes per set.
 */
export const minutesPerSetOf = (source: TrainingSource) =>
  source.plan?.minutes ? source.plan.minutes / Math.max(1, setRange(source.plan.sets).min) : source.minutesPerSet

export type TrainingActivity = {
  source: 'training'
  id: null
  code: string
  description: string
  met: number
  minutes: number
  kcal: number | null // null before the first weigh-in
  note: string // the exercises it comes from
  setMinutes: number // done sets × minutes per set
  overridden: boolean // minutes set by hand for this date
}

/** One activity per code: in the order of the first exercise, then codes that only have minutes set by hand. */
export function fromTraining({ sources, overrides, codes }: TrainingInputs, kg: number | undefined): TrainingActivity[] {
  const done = new Map<string, { minutes: number; exercises: string[] }>()
  for (const source of sources.toSorted((a, b) => a.exerciseId - b.exerciseId)) {
    if (source.setsDone <= 0) continue // (skipped after some sets, as a swap does: those were done)
    const sum = done.get(source.code) ?? { minutes: 0, exercises: [] }
    sum.minutes += source.setsDone * minutesPerSetOf(source)
    sum.exercises.push(source.name)
    done.set(source.code, sum)
  }
  const byHand = new Map(overrides.map((o) => [o.code, o.minutes]))
  const order = [...new Set([...done.keys(), ...byHand.keys()])]
  return order.flatMap((code): TrainingActivity[] => {
    const activity = codes[code]
    if (!activity) return []
    const sets = done.get(code)
    const minutes = byHand.get(code) ?? sets?.minutes ?? 0
    return [
      {
        source: 'training',
        id: null,
        code,
        description: activity.description,
        met: activity.met,
        minutes,
        kcal: kg === undefined ? null : activityKcal(activity.met, kg, minutes),
        note: sets?.exercises.join(', ') ?? '',
        setMinutes: sets?.minutes ?? 0,
        overridden: byHand.has(code),
      },
    ]
  })
}

/** An activity the day's plan still has to come: counted in today's target until it is logged. */
export type PlannedActivity = {
  code: string
  description: string
  met: number
  minutes: number
  kcal: number | null // null before the first weigh-in
  note: string // the exercises it comes from
}

/** The codes of the activities logged by hand among activities (for plannedTraining's logged). */
export const manualCodes = (activities: { source: string; code: string }[]) => activities.filter((a) => a.source === 'manual').map((a) => a.code)

/**
 * Planned (only when inputs.planned, i.e. today): per activity type, the sets still to come of the day's required
 * plan entries that are not skipped (lower end of the planned sets − sets done) × minutes per set (minutesPerSetOf).
 * A type with minutes set by hand that day counts as logged: nothing planned for it. Ordered as fromTraining.
 */
export function plannedTraining(
  { sources, overrides, codes, planned }: TrainingInputs,
  kg: number | undefined,
  logged: Iterable<string> = [],
): PlannedActivity[] {
  if (!planned) return []
  // Minutes set by hand, or an activity of that type logged that day (logged: their codes): it is logged.
  const byHand = new Set([...overrides.map((o) => o.code), ...logged])
  const toCome = new Map<string, { minutes: number; exercises: string[] }>()
  for (const source of sources.toSorted((a, b) => a.exerciseId - b.exerciseId)) {
    if (!source.plan || source.plan.optional || source.skipped || byHand.has(source.code)) continue
    const sets = Math.max(0, setRange(source.plan.sets).min - source.setsDone)
    if (sets === 0) continue
    const sum = toCome.get(source.code) ?? { minutes: 0, exercises: [] }
    sum.minutes += sets * minutesPerSetOf(source)
    sum.exercises.push(source.name)
    toCome.set(source.code, sum)
  }
  return [...toCome].flatMap(([code, { minutes, exercises }]): PlannedActivity[] => {
    const activity = codes[code]
    if (!activity || minutes <= 0) return []
    return [
      {
        code,
        description: activity.description,
        met: activity.met,
        minutes,
        kcal: kg === undefined ? null : activityKcal(activity.met, kg, minutes),
        note: exercises.join(', '),
      },
    ]
  })
}
