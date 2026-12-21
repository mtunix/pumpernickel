// The bands a person owns (their routes: bands.routes.ts): listed, added and changed. Never deleted: an archived band
// stays, so the sets done with it keep it. What a band may hold is shared/training/bands.ts's (the routes check it).
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import type { Band as BandShape, BandColour, BandInput } from '../../shared/training/bands.ts'
import { compareText, rowId } from '../platform/orm-types.ts'
import { Band } from './entities.ts'

/** A band as the API sends it (archived as true or false). */
const bandOf = (row: InferEntity<typeof Band>): BandShape => ({
  id: row.id,
  name: row.name,
  colour: row.colour as BandColour,
  minKg: row.minKg,
  maxKg: row.maxKg,
  owned: row.owned,
  archived: row.archived === 1,
})

/** The columns of a band as sent: its name trimmed, archived as 0 or 1 (left out: not archived). */
const columnsOf = ({ name, colour, minKg, maxKg, owned, archived }: BandInput) => ({
  name: name.trim(),
  colour,
  minKg,
  maxKg,
  owned,
  archived: archived ? 1 : 0,
})

/**
 * The person's bands, archived ones too: by the middle of their range ((min + max) / 2), then by name (in the
 * databases' order, compareText).
 */
export async function bandsOf(em: EntityManager) {
  const bands = (await em.find(Band, {}, { orderBy: { id: 'asc' } })).map(bandOf)
  return bands.sort((a, b) => a.minKg + a.maxKg - (b.minKg + b.maxKg) || compareText(a.name, b.name))
}

/** Adds a band (a name another band of theirs has is refused by the database: the routes answer 400). */
export async function addBand(em: EntityManager, band: BandInput) {
  const id = Number(await em.insert(Band, columnsOf(band)))
  return bandOf(await em.findOneOrFail(Band, { id }))
}

/** Changes the whole band of id (archived and restored too); null when the person has no band of that id. */
export async function changeBand(em: EntityManager, id: unknown, band: BandInput) {
  const row = rowId(id) // one no row can have changes nothing, as SQLite found nothing
  if (row === undefined || !(await em.nativeUpdate(Band, { id: row }, columnsOf(band)))) return null
  return bandOf(await em.findOneOrFail(Band, { id: row }))
}

/** A set's bands as stored ('3,3,5': set_details.bands) and as the API sends them ([3, 3, 5]); none: NULL, null. */
export const bandsIn = (text: string | null | undefined) => (text ? text.split(',').map(Number) : null)

/** A set's bands (their ids, sorted) as stored: '3,3,5'; none: NULL. */
export const bandsText = (ids: readonly number[] | null | undefined) => (ids?.length ? ids.join(',') : null)
