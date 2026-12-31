// What a supplement can be (its units, times of day and schedules), and what a day's amount means against its dose
// (docs/reference/supplements.md): the one rule for Today, the history's dots, the 28 days, the check-in and the
// reminders.

/** The units a dose can have, as stored and sent. */
export const supplementUnits = ['g', 'mg', 'µg', 'IU', 'ml', 'capsule', 'tablet', 'drop', 'scoop']

/** The times of day a supplement is taken, in the order of the day; breakfast, lunch and dinner are the diary's meals. */
export const supplementSlots = ['waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any'] as const
export type SupplementSlot = (typeof supplementSlots)[number]

/** How often: every day, as needed (never expected), on training days, on chosen weekdays. */
export const schedules = ['daily', 'optional', 'training', 'weekdays'] as const
export type Schedule = (typeof schedules)[number]

/** A name up to 60 characters; a dose or an amount taken above 0 and up to 100,000; up to 3 kg of water held. */
export const supplementLimits = { maxName: 60, maxAmount: 100_000, maxWaterKg: 3 }

/** The water a supplement holds with full stores, in kg. */
export const isWaterKg = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= supplementLimits.maxWaterKg

/** Less apart than this, two amounts are the same: 0.7 + 0.1 is 0.7999999999999999, and that is a dose of 0.8. */
const tolerance = 1e-9

export type DoseStatus = 'complete' | 'partial' | 'none'

/** A day's amount against the dose: complete at the dose or above, partial below it, none when nothing was taken. */
export function doseStatus(amount: number | null | undefined, dose: number): DoseStatus {
  if (amount == null || amount <= 0) return 'none'
  return amount >= dose - tolerance ? 'complete' : 'partial'
}

/** Whether more than the dose was taken. */
export const isAboveDose = (amount: number, dose: number) => amount > dose + tolerance
