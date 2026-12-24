// Holidays (see docs/reference/how-it-counts.md, "Holidays"): a week of their own on their dates, over the usual plan.
import { compareText } from '../text.ts'

/**
 * The holiday a date lies in, its first and last day included (on its dates its plan applies). Compared as the
 * databases compare text (compareText): the server's date may be any text from a request's path.
 */
export const holidayOn = <H extends { startsOn: string; endsOn: string }>(holidays: readonly H[], date: string): H | undefined =>
  holidays.find((holiday) => compareText(holiday.startsOn, date) <= 0 && compareText(date, holiday.endsOn) <= 0)
