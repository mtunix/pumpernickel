// A starter plan on the days somebody picks (the picker's second step, client/setup/StarterWeek.tsx, and
// POST /api/setup/starter): its workouts, in their order, on as many training days, and in a plan that climbs the
// climbing days apart from them, with the length of a session.
import type { StarterDay, StarterEntry, StarterTemplate } from './templates.ts'

/** Weekdays are 1 (Monday) to 7. climbing: only of a plan that climbs, and then always. */
export type StarterWeek = { days: number[]; climbing?: { days: number[]; minutes: number } }

export const weekdays = [1, 2, 3, 4, 5, 6, 7]

const isSession = (entry: StarterEntry) => entry.minutes !== undefined

/** The training days without their climbing; a day of only climbing is none. */
const workoutsOf = ({ days }: Pick<StarterTemplate, 'days'>) =>
  days.map((day) => ({ ...day, entries: day.entries.filter((entry) => !isSession(entry)) })).filter((day) => day.entries.length)

const sessionOf = ({ days }: Pick<StarterTemplate, 'days'>) => days.flatMap((day) => day.entries).find(isSession)

/** The week a plan is written for, which the picker starts from. */
export function weekOf(template: Pick<StarterTemplate, 'days'>): StarterWeek {
  const days = workoutsOf(template).map((day) => day.weekday)
  const session = sessionOf(template)
  if (!session) return { days }
  return { days, climbing: { days: template.days.filter((day) => day.entries.some(isSession)).map((day) => day.weekday), minutes: session.minutes! } }
}

/**
 * The plan's days in that week, from Monday on. A session comes after the day's workout, or alone on a day named after
 * it. While there are fewer days than workouts (the picker's preview), the last workouts are left out.
 */
export function arranged(template: Pick<StarterTemplate, 'days'>, week: StarterWeek): StarterDay[] {
  const trainingDays = week.days.toSorted((a, b) => a - b)
  const workouts = workoutsOf(template).slice(0, trainingDays.length)
  const session = sessionOf(template)
  return weekdays.flatMap((weekday) => {
    const workout = workouts[trainingDays.indexOf(weekday)] as StarterDay | undefined
    const { minutes, days: climbingDays } = week.climbing ?? { minutes: 0, days: [] }
    const climbs = session && climbingDays.includes(weekday) ? [{ ...session, reps: `${minutes} min`, minutes }] : []
    if (!workout && !climbs.length) return []
    return [{ weekday, name: workout?.name ?? climbs[0].exercise, entries: [...(workout?.entries ?? []), ...climbs] }]
  })
}

const areWeekdays = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((day) => weekdays.includes(day)) && new Set(value).size === value.length

/** Whether a week sent, or picked so far, suits a plan: a day for each workout and, in a plan that climbs, one to climb. */
export function isWeekFor(template: Pick<StarterTemplate, 'days'>, value: unknown): value is StarterWeek {
  const { days, climbing } = (value ?? {}) as Partial<Record<keyof StarterWeek, unknown>>
  if (!areWeekdays(days) || days.length !== workoutsOf(template).length) return false
  if (!sessionOf(template)) return climbing === undefined
  const { days: climbingDays, minutes } = (climbing ?? {}) as { days?: unknown; minutes?: unknown }
  return areWeekdays(climbingDays) && climbingDays.length > 0 && typeof minutes === 'number' && minutes > 0 && minutes <= 1440
}
