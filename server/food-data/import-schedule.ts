// When the server starts the food import by itself (FOOD_IMPORT=auto, the default; docs/reference/food-data.md, "Food
// data"):
// - first start: no foods.db, or one for another country than the food country → 30 s after the server starts;
// - schedule: the last import is 30 days old (or the first-start one failed) → in the next 04:00–05:00 window, local
//   time (TZ), checked hourly; at most one try a day, so a failure is tried again the next night, not in a loop.
// "Rebuild now" and a country change start it through the API (import-runner.ts), also with FOOD_IMPORT=manual.
import { localDate } from '../../shared/dates.ts'
import type { FoodCountry } from './countries.ts'
import type { FoodImportRunner, FoodsDbInfo, ImportMode } from './import-runner.ts'

const modes: ImportMode[] = ['auto', 'manual', 'off']

/** FOOD_IMPORT, default auto. Throws for anything else, so a typo stops the start (as FOOD_COUNTRY does). */
export function foodImportMode(env: string | undefined): ImportMode {
  const mode = env?.trim().toLowerCase() || 'auto'
  if (!modes.includes(mode as ImportMode)) throw new Error(`Unknown FOOD_IMPORT "${env}". Use auto, manual or off.`)
  return mode as ImportMode
}

export const firstStartDelayMs = 30_000
export const checkEveryMs = 60 * 60_000
export const maxAgeDays = 30
const dayMs = 24 * 60 * 60_000

/** Why foods.db needs building: missing, for another country, or 30 days old; null when it is fine. */
export function importReason(database: FoodsDbInfo | null, country: FoodCountry, now: Date) {
  if (!database) return 'missing' as const
  if (database.country !== country.code) return 'country' as const
  const importedAt = Date.parse(database.importedAt ?? '')
  if (Number.isNaN(importedAt) || now.getTime() - importedAt >= maxAgeDays * dayMs) return 'old' as const
  return null
}

/** The night window: 04:00–05:00 local time, when nobody logs food and a nightly backup is likely done. */
export const inWindow = (now: Date) => now.getHours() === 4

type ScheduleOptions = { mode: ImportMode; country: () => FoodCountry | Promise<FoodCountry>; now?: () => Date }

/**
 * Runs check with the food country: at once when it is known at once, else once it is read (the stored setting). A
 * failure (the database away for a moment) is only logged, as nothing above a timer could take it in and it would end
 * the server; the next hourly check tries again.
 */
async function withCountry(country: ScheduleOptions['country'], check: (country: FoodCountry) => void) {
  try {
    const known = country()
    check(known instanceof Promise ? await known : known)
  } catch (error) {
    console.error('food import: the check for a due import failed:', error)
  }
}

/**
 * The first-start check (once, after 30 s) and the hourly check, for FOOD_IMPORT=auto. Both timers are unref'd (they
 * never keep the process alive); returns a function that clears them.
 */
export function startFoodImportSchedule(runner: FoodImportRunner, options: ScheduleOptions) {
  if (options.mode !== 'auto') return () => {}
  const now = options.now ?? (() => new Date())
  const first = setTimeout(() => void withCountry(options.country, (country) => firstStart(runner, country, now())), firstStartDelayMs)
  const hourly = setInterval(() => void withCountry(options.country, (country) => scheduledCheck(runner, country, now())), checkEveryMs)
  first.unref()
  hourly.unref()
  return () => {
    clearTimeout(first)
    clearInterval(hourly)
  }
}

/**
 * Starts the import when there is no usable foods.db, unless an import failed in the last 24 hours (a container
 * restarting over and over must not download 1.5 GB each time; the night window tries again).
 */
export function firstStart(runner: FoodImportRunner, country: FoodCountry, now: Date) {
  const reason = importReason(runner.database(), country, now)
  if (reason !== 'missing' && reason !== 'country') return false
  const { state, startedAt } = runner.status()
  if (state === 'failed' && startedAt && now.getTime() - Date.parse(startedAt) < dayMs) return false
  return runner.start('first-start', country).started
}

/** In the night window: starts the import when it is due and none was started today (local date). */
export function scheduledCheck(runner: FoodImportRunner, country: FoodCountry, now: Date) {
  if (!inWindow(now) || !importReason(runner.database(), country, now)) return false
  const { state, startedAt } = runner.status()
  if (state === 'running' || (startedAt && localDate(new Date(startedAt)) === localDate(now))) return false
  return runner.start('schedule', country).started
}
