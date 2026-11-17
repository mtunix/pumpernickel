// Profile & goal settings and weigh-ins: GET/PUT /api/profile, /api/weights, /api/weight/:date.
import type { Express } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { addDays, isDate } from './dates.ts'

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
  ); -- plus goal_weight_kg (see addedColumns in db.ts): optional, for the forecast only
  -- One weigh-in per date; entering again replaces it.
  CREATE TABLE IF NOT EXISTS weights (
    date TEXT PRIMARY KEY, -- YYYY-MM-DD
    kg REAL NOT NULL CHECK (kg BETWEEN 20 AND 400)
  );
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
  goalWeightKg: number | null // optional; only for the forecast, the targets don't use it
}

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

export type WeightInfo = {
  kg: number // mean of the weigh-ins asOf−6..asOf
  asOf: string // the asked date, or the last date with weigh-ins before it when its window is empty
  count: number // weigh-ins in the window
  fewDataPoints: boolean // fewer than 3
  weighIn: number | null // the weigh-in on the asked date itself
  changeKg: number | null // this 7-day average minus the one 7 days earlier
  changePct: number | null // the same in % of body weight (per week)
}

function windowAverage(db: DatabaseSync, date: string) {
  const row = db
    .prepare('SELECT avg(kg) AS kg, count(*) AS count FROM weights WHERE date BETWEEN ? AND ?')
    .get(addDays(date, -6), date) as { kg: number | null; count: number }
  return row.count ? { kg: row.kg!, count: row.count } : undefined
}

/** Current weight on date: the 7-day average, falling back to the last known one. Undefined before the first weigh-in. */
export function weightOn(db: DatabaseSync, date: string): WeightInfo | undefined {
  let asOf = date
  let average = windowAverage(db, date)
  if (!average) {
    const last = db.prepare('SELECT max(date) AS date FROM weights WHERE date < ?').get(date)?.date as string | null
    if (!last) return undefined
    asOf = last
    average = windowAverage(db, last)!
  }
  const before = windowAverage(db, addDays(asOf, -7))
  const changeKg = before ? average.kg - before.kg : null
  return {
    kg: average.kg,
    asOf,
    count: average.count,
    fewDataPoints: average.count < 3,
    weighIn: (db.prepare('SELECT kg FROM weights WHERE date = ?').get(date)?.kg as number | undefined) ?? null,
    changeKg,
    changePct: before && changeKg !== null ? (changeKg / before.kg) * 100 : null,
  }
}

/** The 7-day average on each date from..to that has weigh-ins in its window, oldest first. */
export function dailyAverages(db: DatabaseSync, from: string, to: string) {
  const weighIns = db
    .prepare('SELECT date, kg FROM weights WHERE date BETWEEN ? AND ? ORDER BY date')
    .all(addDays(from, -6), to) as { date: string; kg: number }[]
  const averages = []
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const window = weighIns.filter((w) => w.date > addDays(date, -7) && w.date <= date)
    if (window.length) averages.push({ date, kg: window.reduce((sum, w) => sum + w.kg, 0) / window.length })
  }
  return averages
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
  if (profile.adaptiveBaseKcal !== null && typeof profile.adaptiveBaseKcal !== 'number')
    return { error: 'adaptiveBaseKcal must be a number or null.' }
  const goalKg = profile.goalWeightKg
  if (goalKg !== null && (typeof goalKg !== 'number' || !(goalKg >= 20 && goalKg <= 400)))
    return { error: 'The goal weight must be between 20 and 400 kg, or empty.' }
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
    res.json(db.prepare(`SELECT ${profileColumns} FROM profile ORDER BY valid_from`).all())
  })

  // Saves all settings as the version starting on validFrom (replacing one that starts that day). Omitted settings take the defaults.
  app.put('/api/profile', (req, res) => {
    const saved = saveProfile(db, req.body)
    if ('error' in saved) return res.status(400).json(saved)
    res.json(saved)
  })

  // Weigh-ins from..to and the 7-day average on each of those dates that has weigh-ins in its window.
  app.get('/api/weights', (req, res) => {
    const { from, to } = req.query
    if (!isDate(from) || !isDate(to) || from > to || from < addDays(to, -3700))
      return res.status(400).json({ error: 'Send ?from= and ?to= (YYYY-MM-DD, at most 10 years).' })
    const weighIns = db.prepare('SELECT date, kg FROM weights WHERE date BETWEEN ? AND ? ORDER BY date').all(from, to)
    res.json({ weighIns, averages: dailyAverages(db, from, to) })
  })

  app.put('/api/weights/:date', (req, res) => {
    const { date } = req.params
    const { kg } = req.body
    if (!isDate(date) || typeof kg !== 'number') return res.status(400).json({ error: 'Enter the weight in kg.' })
    db.prepare('INSERT INTO weights (date, kg) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET kg = excluded.kg').run(date, kg)
    res.json({ date, kg })
  })

  app.delete('/api/weights/:date', (req, res) => {
    db.prepare('DELETE FROM weights WHERE date = ?').run(req.params.date)
    res.status(204).end()
  })

  // The current (7-day) weight on :date, or null before the first weigh-in.
  app.get('/api/weight/:date', (req, res) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    res.json(weightOn(db, req.params.date) ?? null)
  })
}
