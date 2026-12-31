// Waist and neck measurements (optional, about weekly); their routes (GET /api/waist, GET/PUT/DELETE /api/waist/:date)
// are in waist.routes.ts, their table in entities.ts.
// With both and the profile's height, the US Navy method estimates body fat (men only: for women it needs the hip too).
import type { EntityManager } from '@mikro-orm/core'
import { versionOn } from '../../shared/profile.ts'
import { Waist } from './entities.ts'
import type { Profile } from './profile.ts'

export type Row = { date: string; cm: number; neckCm: number | null }

/** The measurements from..to (each optional), oldest first. */
export async function measurements(em: EntityManager, from?: string, to?: string): Promise<Row[]> {
  const date = { ...(from && { $gte: from }), ...(to && { $lte: to }) }
  const rows = await em.find(Waist, from || to ? { date } : {}, { orderBy: { date: 'asc' } })
  return rows.map(({ date, cm, neckCm }) => ({ date, cm, neckCm: neckCm ?? null }))
}

/** The last measurement on or before date, or null. */
export async function lastOnOrBefore(em: EntityManager, date: string): Promise<Row | null> {
  const row = await em.findOne(Waist, { date: { $lte: date } }, { orderBy: { date: 'desc' } })
  return row && { date: row.date, cm: row.cm, neckCm: row.neckCm ?? null }
}

/** Neck changes slowly: a waist without one is paired with the last neck measured on or before its date. */
export async function lastNeck(em: EntityManager, date: string) {
  const row = await em.findOne(Waist, { date: { $lte: date }, neckCm: { $ne: null } }, { orderBy: { date: 'desc' } })
  return row && { date: row.date, cm: row.neckCm! }
}

/** Body fat in % by the US Navy method for men (cm), to one decimal; null where it gives no sensible number. */
export function navyBodyFatPct(waistCm: number, neckCm: number, heightCm: number) {
  if (waistCm - neckCm <= 0) return null
  const pct = 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450
  return pct > 0 && pct < 75 ? Math.round(pct * 10) / 10 : null
}

/**
 * The body fat of a measurement, with the profile in force then (versions: all of them, profileVersions); null where it
 * can't be estimated: no neck measured yet, no man's profile.
 */
export async function bodyFatOn(em: EntityManager, row: Row, versions: Profile[]) {
  const neck = row.neckCm ?? (await lastNeck(em, row.date))?.cm
  const profile = versionOn(versions, row.date)
  if (neck === undefined || profile?.sex !== 'male') return null
  return navyBodyFatPct(row.cm, neck, profile.heightCm)
}

/** Stores the measurement of its date, in place of the one there was. */
export async function putMeasurement(em: EntityManager, { date, cm, neckCm }: Row) {
  await em.upsert(Waist, { date, cm, neckCm })
}

/** Deletes the measurement of a date, if there is one. */
export async function deleteMeasurement(em: EntityManager, date: string) {
  await em.nativeDelete(Waist, { date })
}
