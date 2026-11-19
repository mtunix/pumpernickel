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

/** True for a real calendar date "YYYY-MM-DD" (not "2026-02-30"). */
export function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parse(value).getTime()) && addDays(value, 0) === value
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
