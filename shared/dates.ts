// Dates are plain "YYYY-MM-DD" strings. They are parsed as UTC so the server's time zone never shifts a day.

function parse(date: string) {
  return new Date(`${date}T00:00:00Z`)
}

/** 1 = Monday ... 7 = Sunday */
export function weekdayOf(date: string) {
  return parse(date).getUTCDay() || 7
}

export function addDays(date: string, days: number) {
  const result = parse(date)
  result.setUTCDate(result.getUTCDate() + days)
  return result.toISOString().slice(0, 10)
}

/** The dates from..to, both included, oldest first (none when to is before from). */
export function datesIn(from: string, to: string) {
  const dates: string[] = []
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date)
  return dates
}

/**
 * The dates the server takes from a request: a century in from either end of the four-digit years, so that whatever
 * it works out from one (weeks before, a year of history, the day after) is a four-digit date too. Before the year 1
 * JavaScript writes "-000001-12-31" and Postgres has no year 0; after 9999 JavaScript writes "+010000-01-01": loops
 * over such days never ended, and Postgres refused them with an error.
 */
export const firstDate = '0100-01-01'
export const lastDate = '9899-12-31'

/** True for a real calendar date "YYYY-MM-DD" (not "2026-02-30") from firstDate to lastDate. */
export function isDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(parse(value).getTime()) &&
    addDays(value, 0) === value &&
    value >= firstDate &&
    value <= lastDate
  )
}

/** Monday and Sunday of the week that contains date. */
export function weekOf(date: string) {
  const start = addDays(date, 1 - weekdayOf(date))
  return { start, end: addDays(start, 6) }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** The local date "YYYY-MM-DD" of a moment (the server's TZ, Europe/Berlin in docker-compose). */
export function localDate(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** The local time "HH:MM" of a moment, as localDate: such times compare as text. */
export function localTime(now = new Date()) {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`
}

/** True for a time of day "HH:MM" from 00:00 to 23:59, as localTime gives it. */
export const isTime = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
