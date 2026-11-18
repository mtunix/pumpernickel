// "From training" as a pure function: the date's done sets of exercises that count as an activity → minutes per
// activity (done sets × minutes per set, or the minutes set by hand for that date) → kcal at the current weight.
// The server (activities.ts) and the offline overlay (client/offline/writes.ts) both work it out here.
import { activityKcal } from '../energy.ts'

/** An exercise whose sets count as an activity, with the date's sets. */
export type TrainingSource = {
  exerciseId: number
  name: string
  code: string // Compendium code
  minutesPerSet: number // incl. rest
  setsDone: number
  skipped: boolean
}

/** What "From training" of a date is worked out from. */
export type TrainingInputs = {
  sources: TrainingSource[] // every exercise that counts as an activity (so one done offline can be added), by id
  overrides: { code: string; minutes: number }[] // minutes set by hand for this date
  codes: Record<string, { description: string; met: number }> // the Compendium entries of the codes above
}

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
    if (source.setsDone <= 0 || source.skipped) continue
    const sum = done.get(source.code) ?? { minutes: 0, exercises: [] }
    sum.minutes += source.setsDone * source.minutesPerSet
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
