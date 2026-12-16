// Dates are "YYYY-MM-DD" strings, like in the API. They are handled as UTC so no time zone can shift a day.
// The one place that writes dates and times for people: in the locale of the language & format setting (i18n/),
// e.g. "Wed 16 Dec" (en-GB), "Wed, Dec 16" (en-US), "Mi., 16. Dez." (de-DE). The week starts on Monday everywhere.
import { getLocale } from './i18n/index.ts'

const formats = new Map<string, Intl.DateTimeFormat>()

/** A date written with these Intl options in the locale now (formats are kept per locale and options). */
function format(date: Date, options: Intl.DateTimeFormatOptions) {
  const locale = getLocale()
  const key = `${locale} ${JSON.stringify(options)}`
  let formatter = formats.get(key)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options)
    formats.set(key, formatter)
  }
  return formatter.format(date)
}

const utc = (date: string) => new Date(`${date}T00:00:00Z`)

/** "Wednesday 16 December", "Wednesday, December 16", "Mittwoch, 16. Dezember" */
export const formatDay = (date: string) =>
  format(utc(date), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

export function addDays(date: string, days: number) {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCDate(result.getUTCDate() + days)
  return result.toISOString().slice(0, 10)
}

/** "16 Dec", "Dec 16", "16. Dez." */
export const formatShortDay = (date: string) => format(utc(date), { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** "Fri 6 Nov", "Fri, Nov 6", "Fr., 6. Nov." */
export const formatWeekdayShort = (date: string) =>
  format(utc(date), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

/** A week or other span: "9–15 Nov", "Nov 9–15", "9.–15. Nov."; across months "27 Oct – 2 Nov". */
export function formatDayRange(start: string, end: string) {
  if (start.slice(0, 7) !== end.slice(0, 7)) return `${formatShortDay(start)} – ${formatShortDay(end)}`
  const locale = getLocale()
  const parts = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).formatToParts(utc(start))
  const month = parts.find((part) => part.type === 'month')!.value
  const [from, to] = [Number(start.slice(8)), Number(end.slice(8))]
  if (locale === 'en-US') return `${month} ${from}–${to}`
  if (locale === 'de-DE') return `${from}.–${to}. ${month}`
  return `${from}–${to} ${month}`
}

/** "7 Dec 2026", "Dec 7, 2026", "7. Dez. 2026" */
export const formatShortDate = (date: string) =>
  format(utc(date), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** "24 Nov", with the year when it isn't today's year: "28 May 2025". */
export const formatShortDayOrDate = (date: string, today: string) =>
  date.slice(0, 4) === today.slice(0, 4) ? formatShortDay(date) : formatShortDate(date)

/** A moment (ISO time) as its local date: "16 December 2026", "December 16, 2026", "16. Dezember 2026"; short: "16 Dec 2026". */
export const formatMomentDate = (iso: string, month: 'long' | 'short' = 'long') =>
  format(new Date(iso), { day: 'numeric', month, year: 'numeric' })

/** The name of a weekday, 1 = Monday … 7 = Sunday: "Monday" / "Mon", "Montag" / "Mo". */
export const weekdayName = (weekday: number, width: 'long' | 'short' = 'long') =>
  format(utc(addDays('2024-01-01', weekday - 1)), { weekday: width, timeZone: 'UTC' }) // 2024-01-01 was a Monday

/** A time of day "HH:MM" as written: "09:30", "20:00" (en-GB, de-DE, 24 h); "9:30 AM", "8:00 PM" (en-US, 12 h). */
export function formatTime(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  const hour = getLocale() === 'en-US' ? 'numeric' : '2-digit'
  return format(new Date(Date.UTC(2024, 0, 1, hours, minutes)), { hour, minute: '2-digit', timeZone: 'UTC' })
}

/** Today's date on this device, as "YYYY-MM-DD". */
export function localToday() {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
