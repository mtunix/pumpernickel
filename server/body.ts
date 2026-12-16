// Profile & goal settings, and the weigh-in routes: GET/PUT /api/profile, /api/weights, /api/weight/:date (the
// weigh-ins themselves are weight.ts's).
import type { Express } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { addDays, isDate } from './dates.ts'
import { unitsOf } from './settings.ts'
import { formatKcal, formatNumber, heightLimits, weightLimits, type UnitSystem } from './units.ts'
import { requestEm } from './request-em.ts'
import { deleteWeighIn, loadWeightLog, putWeighIn } from './weight.ts'
import { t } from './i18n/index.ts'

export const bodySchema = `
  -- Profile and goal settings. A row applies from valid_from until the next one, so a past day is
  -- always judged by the settings it had. Amounts: rate_pct is % body weight per week, fixed_kcal kcal
  -- per day; goal says whether they are lost or gained.
  CREATE TABLE IF NOT EXISTS profile (
    valid_from TEXT PRIMARY KEY, -- YYYY-MM-DD
    sex TEXT NOT NULL CHECK (sex IN ('male', 'female')),
    birth_date TEXT NOT NULL,
    height_cm REAL NOT NULL CHECK (height_cm BETWEEN 100 AND 250),
    pal REAL NOT NULL CHECK (pal BETWEEN 1 AND 2.5), -- activity level of a day without training
    goal TEXT NOT NULL CHECK (goal IN ('cut', 'maintain', 'gain')),
    goal_mode TEXT NOT NULL CHECK (goal_mode IN ('rate', 'kcal')),
    rate_pct REAL NOT NULL CHECK (rate_pct BETWEEN 0 AND 2),
    fixed_kcal REAL NOT NULL CHECK (fixed_kcal BETWEEN 0 AND 1500),
    macro_mode TEXT NOT NULL CHECK (macro_mode IN ('perKg', 'ratio')),
    protein_per_kg REAL NOT NULL CHECK (protein_per_kg >= 0),
    fat_per_kg REAL NOT NULL CHECK (fat_per_kg >= 0),
    protein_pct REAL NOT NULL,
    carbs_pct REAL NOT NULL,
    fat_pct REAL NOT NULL,
    activity_share REAL NOT NULL CHECK (activity_share BETWEEN 0 AND 1),
    fibre_min_g REAL NOT NULL,
    salt_max_g REAL NOT NULL,
    sugar_max_pct REAL NOT NULL,
    saturated_fat_max_pct REAL NOT NULL,
    tdee_mode TEXT NOT NULL CHECK (tdee_mode IN ('formula', 'adaptive')),
    adaptive_base_kcal REAL, -- accepted adaptive TDEE estimate, used while tdee_mode = 'adaptive'
    CHECK (abs(protein_pct + carbs_pct + fat_pct - 100) < 0.01)
  ); -- plus goal_weight_kg and adaptive_activity_kcal (see addedColumns in db.ts)
`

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

/** The settings in force on date: the latest version from then or before, else the first one. */
export function profileOn(db: DatabaseSync, date: string) {
  const row =
    db.prepare(`SELECT ${profileColumns} FROM profile WHERE valid_from <= ? ORDER BY valid_from DESC LIMIT 1`).get(date) ??
    db.prepare(`SELECT ${profileColumns} FROM profile ORDER BY valid_from LIMIT 1`).get()
  return row as Profile | undefined
}

/** All versions, oldest first. */
export function profileVersions(db: DatabaseSync) {
  return db.prepare(`SELECT ${profileColumns} FROM profile ORDER BY valid_from`).all() as Profile[]
}

/** The version in force on date among versions (oldest first), as profileOn. */
export function versionOn(versions: Profile[], date: string) {
  return versions.findLast((version) => version.validFrom <= date) ?? versions[0]
}

/**
 * Stores settings as the version starting on validFrom (replacing one that starts that day); omitted settings
 * take the defaults. Returns the version, or { error } for invalid input.
 */
export function saveProfile(db: DatabaseSync, settings: Record<string, unknown>): Profile | { error: string } {
  const profile: Record<string, unknown> = { ...profileDefaults, ...settings }
  const invalid = numberFields.find((field) => typeof profile[field] !== 'number' || !Number.isFinite(profile[field]))
  if (invalid) return { error: `${invalid} must be a number.` }
  if (!isDate(profile.validFrom) || !isDate(profile.birthDate))
    return { error: 'validFrom and birthDate must be dates (YYYY-MM-DD).' }
  const outside = ranges.find(({ field, min, max }) => !((profile[field] as number) >= min && (profile[field] as number) <= max))
  if (outside) return { error: outside.error(unitsOf(db)) }
  if (Math.abs((profile.proteinPct as number) + (profile.carbsPct as number) + (profile.fatPct as number) - 100) >= 0.01)
    return { error: t().body.macrosSum }
  if (profile.adaptiveBaseKcal !== null && typeof profile.adaptiveBaseKcal !== 'number')
    return { error: 'adaptiveBaseKcal must be a number or null.' }
  const meanActivity = profile.adaptiveActivityKcal
  if (meanActivity !== null && (typeof meanActivity !== 'number' || !(meanActivity >= 0)))
    return { error: 'adaptiveActivityKcal must be a number of 0 or more, or null.' }
  const goalKg = profile.goalWeightKg
  if (goalKg !== null && (typeof goalKg !== 'number' || !(goalKg >= weightRange.min && goalKg <= weightRange.max)))
    return { error: t().body.goalWeight(weightLimits(weightRange.min, weightRange.max, unitsOf(db))) }
  db.prepare(
    `INSERT OR REPLACE INTO profile (${fields.map(snake).join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`,
  ).run(...fields.map((field) => profile[field] as SQLInputValue))
  return profileOn(db, profile.validFrom as string)!
}

export function registerBodyRoutes(app: Express, db: DatabaseSync) {
  app.get('/api/profile/defaults', (_req, res) => {
    res.json(profileDefaults)
  })

  // The profile in force on ?date (default: the latest one), or null before it was filled in.
  app.get('/api/profile', (req, res) => {
    res.json(profileOn(db, String(req.query.date ?? '9999-12-31')) ?? null)
  })

  app.get('/api/profile/versions', (_req, res) => {
    res.json(profileVersions(db))
  })

  // Saves all settings as the version starting on validFrom (replacing one that starts that day). Omitted settings take the defaults.
  app.put('/api/profile', (req, res) => {
    const saved = saveProfile(db, req.body)
    if ('error' in saved) return res.status(400).json(saved)
    res.json(saved)
  })

  // Weigh-ins from..to and the 7-day average on each of those dates that has weigh-ins in its window; with creatine
  // logged and holding water somewhere in the range, also those averages without the water (withoutWater).
  app.get('/api/weights', async (req, res) => {
    const { from, to } = req.query
    if (!isDate(from) || !isDate(to) || from > to || from < addDays(to, -3700))
      return res.status(400).json({ error: 'Send ?from= and ?to= (YYYY-MM-DD, at most 10 years).' })
    const log = await loadWeightLog(requestEm(), db)
    const averages = log.averages(from, to)
    const withoutWater = log.water.tracked ? log.averagesWithoutWater(from, to) : []
    const holdsWater = withoutWater.some((row, i) => averages[i].kg - row.kg >= 0.05)
    res.json({ weighIns: log.weighIns(from, to), averages, ...(holdsWater && { withoutWater }) })
  })

  app.put('/api/weights/:date', async (req, res) => {
    const { date } = req.params
    const { kg } = req.body
    if (!isDate(date) || typeof kg !== 'number' || !(kg >= weightRange.min && kg <= weightRange.max))
      return res.status(400).json({ error: t().body.weight(weightLimits(weightRange.min, weightRange.max, unitsOf(db))) })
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
    res.json((await loadWeightLog(requestEm(), db)).current(req.params.date) ?? null)
  })
}
