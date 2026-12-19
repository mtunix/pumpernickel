// Profile & goal settings: the versions, the one in force on a date, and storing one. The table is in entities.ts, the
// routes (GET/PUT /api/profile, with the weigh-ins' /api/weights and /api/weight/:date) in body.routes.ts.
import type { EntityManager } from '@mikro-orm/core'
import { isDate } from '../../shared/dates.ts'
import { unitsOf } from '../settings/index.ts'
import { formatKcal, formatNumber, heightLimits, weightLimits, type UnitSystem } from '../../shared/units.ts'
import { t } from '../../shared/i18n/index.ts'
import { assertBindable } from '../platform/orm-types.ts'
import { Profile } from './entities.ts'

// The table goes out with the type of the same name below (a version as the API sends it): setup.ts reads the table.
export { Profile }

/** Whether a profile version is stored. */
export async function hasProfile(em: EntityManager) {
  return (await em.find(Profile, {}, { limit: 1 })).length > 0
}

export const profileDefaults = {
  pal: 1.4,
  goal: 'cut',
  goalMode: 'rate',
  ratePct: 0.5,
  fixedKcal: 500,
  macroMode: 'perKg',
  proteinPerKg: 2.0,
  fatPerKg: 0.8,
  proteinPct: 30,
  carbsPct: 40,
  fatPct: 30,
  activityShare: 0.5,
  fibreMinG: 30,
  saltMaxG: 6,
  sugarMaxPct: 10,
  saturatedFatMaxPct: 10,
  tdeeMode: 'formula',
  adaptiveBaseKcal: null,
  adaptiveActivityKcal: null,
  goalWeightKg: null,
}

export type Profile = {
  validFrom: string
  sex: 'male' | 'female'
  birthDate: string
  heightCm: number
  pal: number
  goal: 'cut' | 'maintain' | 'gain'
  goalMode: 'rate' | 'kcal'
  ratePct: number
  fixedKcal: number
  macroMode: 'perKg' | 'ratio'
  proteinPerKg: number
  fatPerKg: number
  proteinPct: number
  carbsPct: number
  fatPct: number
  activityShare: number
  fibreMinG: number
  saltMaxG: number
  sugarMaxPct: number
  saturatedFatMaxPct: number
  tdeeMode: 'formula' | 'adaptive'
  adaptiveBaseKcal: number | null
  adaptiveActivityKcal: number | null // daily mean activity kcal in the accepted estimate's window; null = 0
  goalWeightKg: number | null // optional; only for the forecast, the targets don't use it
}

/** The CHECKs of the profile table a form can break, in words (the table still checks them), in the units shown. */
const ranges = [
  { field: 'heightCm', min: 100, max: 250, error: (units: UnitSystem) => t().body.height(heightLimits(100, 250, units)) },
  { field: 'pal', min: 1, max: 2.5, error: () => t().body.pal(formatNumber(1), formatNumber(2.5)) },
  { field: 'ratePct', min: 0, max: 2, error: () => t().body.pace(formatNumber(0), formatNumber(2)) },
  { field: 'fixedKcal', min: 0, max: 1500, error: () => t().body.deficit(formatKcal(0), formatKcal(1500)) },
  { field: 'activityShare', min: 0, max: 1, error: () => t().body.activityShare(formatNumber(0), formatNumber(100)) },
] as const

/** What a weigh-in (and a goal weight) may be, as the weights table checks it. */
export const weightRange = { min: 20, max: 400 }

const fields = Object.keys({ validFrom: 0, sex: 0, birthDate: 0, heightCm: 0, ...profileDefaults })
const numberFields = fields.filter((field) => typeof profileDefaults[field as keyof typeof profileDefaults] === 'number')

/** All versions, oldest first: each with its settings in the order of fields (as the API has always sent them). */
export async function profileVersions(em: EntityManager): Promise<Profile[]> {
  const rows = await em.find(Profile, {}, { orderBy: { validFrom: 'asc' } })
  return rows.map((row) => Object.fromEntries(fields.map((field) => [field, row[field as keyof typeof row] ?? null])) as Profile)
}

/**
 * The settings in force on date: the latest version from then or before, else the first one. Compared in TypeScript
 * (there are a handful of versions): ?date= of GET /api/profile may be any text, which SQLite compared as text and
 * Postgres would refuse.
 */
export async function profileOn(em: EntityManager, date: string): Promise<Profile | undefined> {
  return versionOn(await profileVersions(em), date)
}

/** The version in force on date among versions (oldest first), as profileOn; undefined without versions. */
export function versionOn(versions: Profile[], date: string): Profile | undefined {
  return versions.findLast((version) => version.validFrom <= date) ?? versions[0]
}

/**
 * Stores settings as the version starting on validFrom (replacing one that starts that day); omitted settings
 * take the defaults. Returns the version, or { error } for invalid input.
 */
export async function saveProfile(em: EntityManager, settings: Record<string, unknown>): Promise<Profile | { error: string }> {
  const profile: Record<string, unknown> = { ...profileDefaults, ...settings }
  const invalid = numberFields.find((field) => typeof profile[field] !== 'number' || !Number.isFinite(profile[field]))
  if (invalid) return { error: `${invalid} must be a number.` }
  if (!isDate(profile.validFrom) || !isDate(profile.birthDate)) return { error: 'validFrom and birthDate must be dates (YYYY-MM-DD).' }
  const outside = ranges.find(({ field, min, max }) => !((profile[field] as number) >= min && (profile[field] as number) <= max))
  if (outside) return { error: outside.error(await unitsOf(em)) }
  if (Math.abs((profile.proteinPct as number) + (profile.carbsPct as number) + (profile.fatPct as number) - 100) >= 0.01) return { error: t().body.macrosSum }
  if (profile.adaptiveBaseKcal !== null && typeof profile.adaptiveBaseKcal !== 'number') return { error: 'adaptiveBaseKcal must be a number or null.' }
  const meanActivity = profile.adaptiveActivityKcal
  if (meanActivity !== null && (typeof meanActivity !== 'number' || !(meanActivity >= 0)))
    return { error: 'adaptiveActivityKcal must be a number of 0 or more, or null.' }
  const goalKg = profile.goalWeightKg
  if (goalKg !== null && (typeof goalKg !== 'number' || !(goalKg >= weightRange.min && goalKg <= weightRange.max)))
    return { error: t().body.goalWeight(weightLimits(weightRange.min, weightRange.max, await unitsOf(em))) }
  // What node:sqlite could not bind (a missing setting, true, an object) failed with this error before the ORM: a 500,
  // as before. Anything else goes to the table, whose CHECKs and NOT NULLs refuse what is wrong (a 400, app.ts).
  assertBindable(...fields.map((field) => profile[field]))
  // INSERT OR REPLACE as before: the version starting that day is deleted and the new one added (in SQLite it also
  // goes to the end of the table, where /api/export.json lists it).
  const data = Object.fromEntries(fields.map((field) => [field, profile[field]])) as Profile
  await em.transactional(async (em) => {
    await em.nativeDelete(Profile, { validFrom: data.validFrom })
    await em.insert(Profile, data)
  })
  return (await profileOn(em, data.validFrom))!
}
