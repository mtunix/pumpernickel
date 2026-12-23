// Which usual plan applies on a date, and how plans' and holidays' dates are written: for the Plan page (PlanPage.tsx,
// HolidayCards.tsx) and Training (EmptyDay.tsx, TrainingPage.tsx), which reach them without the Plan page's code. The
// holiday of a date: holidayOn in shared/training/holidays.ts.
import { formatShortDate } from '../../common/dates.ts'
import { getT } from '../../i18n/index.ts'
import type { Plan } from '../types.ts'

/** The plan that applies on date: the last one started by then, else the first one (as on the server). */
export function planOn(plans: Plan[], date: string): Plan | undefined {
  return [...plans].reverse().find((plan) => plan.startsOn <= date) ?? plans[0]
}

/**
 * "Since 7 Dec 2026", "From 14 Dec 2026" (not started yet), "2 Nov 2026 – 6 Dec 2026" (one that has ended, and a
 * holiday); inSentence: "since 7 Dec 2026".
 */
export function planRange(plan: Plan, today: string, inSentence = false) {
  if (plan.endsOn) return `${formatShortDate(plan.startsOn)} – ${formatShortDate(plan.endsOn)}`
  const range = getT().plan.range
  const upcoming = plan.startsOn > today
  const say = inSentence ? (upcoming ? range.fromInSentence : range.sinceInSentence) : upcoming ? range.from : range.since
  return say(formatShortDate(plan.startsOn))
}
