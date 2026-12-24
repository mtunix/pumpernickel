// How well a supplement was taken over a range: the days taken among the days due (schedule.ts), and of those the
// days complete (shared/supplements.ts) at the dose (today's: a changed dose grades the past again). As needed, no day is
// due and every day taken counts. Pure; supplements.ts reads the supplements, their intakes and the training days for
// the Supplements list (28 days) and the weekly check-in (last week).
import { addDays } from '../../shared/dates.ts'
import { doseStatus } from '../../shared/supplements.ts'
import { isDue, type Schedule } from './schedule.ts'

export type Intake = { supplementId: number; date: string; amount: number }

export type AdherenceCounts = {
  taken: number // days counted with an intake, complete or partial
  complete: number // of those, the days the amount reached the dose
  due: number | null // days due from..to; null as needed, and then every day counts
}

/** One supplement from..to (inclusive). Intakes of other supplements and other dates are ignored. */
export function adherence(
  s: { id: number; dose: number; schedule: Schedule; weekdays: readonly number[] | null },
  intakes: readonly Intake[],
  from: string,
  to: string,
  trainingDays: ReadonlySet<string>,
): AdherenceCounts {
  const dueOn = (date: string) => isDue(s, date, trainingDays.has(date))
  const asNeeded = s.schedule === 'optional'
  const taken = intakes.filter((i) => i.supplementId === s.id && i.date >= from && i.date <= to && (asNeeded || dueOn(i.date)))
  let due = 0
  for (let date = from; date <= to; date = addDays(date, 1)) if (dueOn(date)) due++
  return { taken: taken.length, complete: taken.filter((i) => doseStatus(i.amount, s.dose) === 'complete').length, due: asNeeded ? null : due }
}
