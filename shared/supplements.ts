// What a day's amount of a supplement means against its dose (docs/reference/supplements.md, "Doses in steps"): the one
// rule for Today, the history's dots, the 28 days, the check-in and the reminders.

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
