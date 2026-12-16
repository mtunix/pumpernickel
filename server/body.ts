// Profile & goal settings, and the weigh-in routes: GET/PUT /api/profile, /api/weights, /api/weight/:date (the
// weigh-ins themselves are weight.ts's).
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { addDays, isDate } from './dates.ts'
import { unitsOf } from './settings.ts'
import { formatKcal, formatNumber, heightLimits, weightLimits, type UnitSystem } from './units.ts'
import { requestEm } from './request-em.ts'
import { deleteWeighIn, loadWeightLog, putWeighIn } from './weight.ts'
import { t } from './i18n/index.ts'
import { defineEntity, p, type EntityManager } from '@mikro-orm/core'
import { DayType, RealType } from './orm-types.ts'

/**
 * Profile and goal settings. A row applies from validFrom until the next one, so a past day is always judged by the
 * settings it had. Amounts: ratePct is % body weight per week, fixedKcal kcal per day; goal says whether they are lost
 * or gained.
 */
export const Profile = defineEntity({
  name: 'Profile',
  tableName: 'profile',
  properties: {
    validFrom: p.type(DayType).primary(), // YYYY-MM-DD
    sex: p.text(), // 'male' or 'female'
    birthDate: p.type(DayType),
    heightCm: p.type(RealType),
    pal: p.type(RealType), // activity level of a day without training
    goal: p.text(), // 'cut', 'maintain' or 'gain'
    goalMode: p.text(), // 'rate' or 'kcal'
    ratePct: p.type(RealType),
    fixedKcal: p.type(RealType),
    macroMode: p.text(), // 'perKg' or 'ratio'
    proteinPerKg: p.type(RealType),
    fatPerKg: p.type(RealType),
    proteinPct: p.type(RealType),
    carbsPct: p.type(RealType),
    fatPct: p.type(RealType),
    activityShare: p.type(RealType),
    fibreMinG: p.type(RealType),
    saltMaxG: p.type(RealType),
    sugarMaxPct: p.type(RealType),
    saturatedFatMaxPct: p.type(RealType),
    tdeeMode: p.text(), // 'formula' or 'adaptive'
    adaptiveBaseKcal: p.type(RealType).nullable(), // accepted adaptive TDEE estimate, used while tdee_mode = 'adaptive'
    goalWeightKg: p.type(RealType).nullable(), // optional, for the forecast only
    // Daily mean activity kcal in the window of the accepted adaptive estimate (see adaptiveBase); NULL = 0.
    adaptiveActivityKcal: p.type(RealType).nullable(),
  },
  checks: [
    { name: 'profile_sex_check', expression: "sex IN ('male', 'female')" },
    { name: 'profile_height_cm_check', expression: 'height_cm BETWEEN 100 AND 250' },
    { name: 'profile_pal_check', expression: 'pal BETWEEN 1 AND 2.5' },
    { name: 'profile_goal_check', expression: "goal IN ('cut', 'maintain', 'gain')" },
    { name: 'profile_goal_mode_check', expression: "goal_mode IN ('rate', 'kcal')" },
    { name: 'profile_rate_pct_check', expression: 'rate_pct BETWEEN 0 AND 2' },
    { name: 'profile_fixed_kcal_check', expression: 'fixed_kcal BETWEEN 0 AND 1500' },
    { name: 'profile_macro_mode_check', expression: "macro_mode IN ('perKg', 'ratio')" },
    { name: 'profile_protein_per_kg_check', expression: 'protein_per_kg >= 0' },
    { name: 'profile_fat_per_kg_check', expression: 'fat_per_kg >= 0' },
    { name: 'profile_activity_share_check', expression: 'activity_share BETWEEN 0 AND 1' },
    { name: 'profile_tdee_mode_check', expression: "tdee_mode IN ('formula', 'adaptive')" },
    { name: 'profile_goal_weight_kg_check', expression: 'goal_weight_kg BETWEEN 20 AND 400' },
    { name: 'profile_adaptive_activity_kcal_check', expression: 'adaptive_activity_kcal >= 0' },
    { name: 'profile_pct_check', expression: 'abs(protein_pct + carbs_pct + fat_pct - 100) < 0.01' },
  ],
})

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
const weightRange = { min: 20, max: 400 }

const snake = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
const fields = Object.keys({ validFrom: 0, sex: 0, birthDate: 0, heightCm: 0, ...profileDefaults })
const numberFields = fields.filter((field) => typeof profileDefaults[field as keyof typeof profileDefaults] === 'number')
const profileColumns = fields.map((field) => `${snake(field)} AS ${field}`).join(', ')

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

// TEMP(orm-port 1e): sync variant for day-energy.ts, remove when it is ported
export function profileVersionsSync(db: DatabaseSync) {
  return db.prepare(`SELECT ${profileColumns} FROM profile ORDER BY valid_from`).all() as Profile[]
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
  if (!isDate(profile.validFrom) || !isDate(profile.birthDate))
    return { error: 'validFrom and birthDate must be dates (YYYY-MM-DD).' }
  const outside = ranges.find(({ field, min, max }) => !((profile[field] as number) >= min && (profile[field] as number) <= max))
  if (outside) return { error: outside.error(await unitsOf(em)) }
  if (Math.abs((profile.proteinPct as number) + (profile.carbsPct as number) + (profile.fatPct as number) - 100) >= 0.01)
    return { error: t().body.macrosSum }
  if (profile.adaptiveBaseKcal !== null && typeof profile.adaptiveBaseKcal !== 'number')
    return { error: 'adaptiveBaseKcal must be a number or null.' }
  const meanActivity = profile.adaptiveActivityKcal
  if (meanActivity !== null && (typeof meanActivity !== 'number' || !(meanActivity >= 0)))
    return { error: 'adaptiveActivityKcal must be a number of 0 or more, or null.' }
  const goalKg = profile.goalWeightKg
  if (goalKg !== null && (typeof goalKg !== 'number' || !(goalKg >= weightRange.min && goalKg <= weightRange.max)))
    return { error: t().body.goalWeight(weightLimits(weightRange.min, weightRange.max, await unitsOf(em))) }
  // What node:sqlite could not bind (a missing setting, true, an object) failed with this error before the ORM: a 500,
  // as before. Anything else goes to the table, whose CHECKs and NOT NULLs refuse what is wrong (a 400, app.ts).
  const unbound = fields.findIndex((field) => !bindable(profile[field]))
  if (unbound >= 0) throw new TypeError(`Provided value cannot be bound to SQLite parameter ${unbound + 1}.`)
  // INSERT OR REPLACE as before: the version starting that day is deleted and the new one added (in SQLite it also
  // goes to the end of the table, where /api/export.json lists it).
  const data = Object.fromEntries(fields.map((field) => [field, profile[field]])) as Profile
  await em.transactional(async (em) => {
    await em.nativeDelete(Profile, { validFrom: data.validFrom })
    await em.insert(Profile, data)
  })
  return (await profileOn(em, data.validFrom))!
}

/** A value node:sqlite binds to a parameter. */
const bindable = (value: unknown) =>
  value === null || ['number', 'bigint', 'string'].includes(typeof value) || ArrayBuffer.isView(value)

export function registerBodyRoutes(app: Express) {
  app.get('/api/profile/defaults', (_req, res) => {
    res.json(profileDefaults)
  })

  // The profile in force on ?date (default: the latest one), or null before it was filled in.
  app.get('/api/profile', async (req, res) => {
    res.json((await profileOn(requestEm(), String(req.query.date ?? '9999-12-31'))) ?? null)
  })

  app.get('/api/profile/versions', async (_req, res) => {
    res.json(await profileVersions(requestEm()))
  })

  // Saves all settings as the version starting on validFrom (replacing one that starts that day). Omitted settings take the defaults.
  app.put('/api/profile', async (req, res) => {
    const saved = await saveProfile(requestEm(), req.body)
    if ('error' in saved) return res.status(400).json(saved)
    res.json(saved)
  })

  // Weigh-ins from..to and the 7-day average on each of those dates that has weigh-ins in its window; with creatine
  // logged and holding water somewhere in the range, also those averages without the water (withoutWater).
  app.get('/api/weights', async (req, res) => {
    const { from, to } = req.query
    if (!isDate(from) || !isDate(to) || from > to || from < addDays(to, -3700))
      return res.status(400).json({ error: 'Send ?from= and ?to= (YYYY-MM-DD, at most 10 years).' })
    const log = await loadWeightLog(requestEm())
    const averages = log.averages(from, to)
    const withoutWater = log.water.tracked ? log.averagesWithoutWater(from, to) : []
    const holdsWater = withoutWater.some((row, i) => averages[i].kg - row.kg >= 0.05)
    res.json({ weighIns: log.weighIns(from, to), averages, ...(holdsWater && { withoutWater }) })
  })

  app.put('/api/weights/:date', async (req, res) => {
    const { date } = req.params
    const { kg } = req.body
    if (!isDate(date) || typeof kg !== 'number' || !(kg >= weightRange.min && kg <= weightRange.max))
      return res.status(400).json({ error: t().body.weight(weightLimits(weightRange.min, weightRange.max, await unitsOf(requestEm()))) })
    await putWeighIn(requestEm(), date, kg)
    res.json({ date, kg })
  })

  app.delete('/api/weights/:date', async (req, res) => {
    // Only real dates are stored, so nothing else can be there; Postgres would refuse it or take 'today' for a date.
    if (isDate(req.params.date)) await deleteWeighIn(requestEm(), req.params.date)
    res.status(204).end()
  })

  // The current (7-day) weight on :date, or null before the first weigh-in.
  app.get('/api/weight/:date', async (req, res) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    res.json((await loadWeightLog(requestEm())).current(req.params.date) ?? null)
  })
}
