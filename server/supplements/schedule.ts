// How often a supplement is taken, and so whether it is due on a date: every day, as needed (never expected), on
// training days, or on chosen weekdays. Pure; supplements.ts reads the training days and stores the weekdays as bits.
import { weekdayOf } from '../../shared/dates.ts'

export const schedules = ['daily', 'optional', 'training', 'weekdays'] as const
export type Schedule = (typeof schedules)[number]

/** Weekdays (1 = Monday … 7 = Sunday) as stored: bit 1 = Monday … 64 = Sunday. */
export const weekdayBits = (days: readonly number[]) => days.reduce((bits, day) => bits | (1 << (day - 1)), 0)

/** The weekdays of stored bits, Monday first. */
export const weekdaysOf = (bits: number) => [1, 2, 3, 4, 5, 6, 7].filter((day) => bits & (1 << (day - 1)))

/** Whether a supplement is expected on date; trainingDay: the plan has a required exercise then, or sets were logged. */
export function isDue(s: { schedule: Schedule; weekdays: readonly number[] | null }, date: string, trainingDay: boolean) {
  switch (s.schedule) {
    case 'daily':
      return true
    case 'optional':
      return false
    case 'training':
      return trainingDay
    case 'weekdays':
      return (s.weekdays ?? []).includes(weekdayOf(date))
  }
}
