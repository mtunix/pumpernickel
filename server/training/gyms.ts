// The gyms a person boulders in and their colours, easiest first (their routes: gyms.routes.ts): listed, added and
// changed. Neither is ever deleted: archived ones stay, so the boulders climbed keep their colour. What a gym may hold
// is shared/training/climbs.ts's (the routes check it).
import type { EntityManager } from '@mikro-orm/core'
import type { Gym as GymShape, GymInput, Swatch } from '../../shared/training/climbs.ts'
import { groupBy, rowId } from '../platform/orm-types.ts'
import { Gym, GymColour } from './entities.ts'

/** The person's gyms, archived ones too, in the order they were added; each with all its colours, easiest first. */
export async function gymsOf(em: EntityManager): Promise<GymShape[]> {
  const gyms = await em.find(Gym, {}, { orderBy: { id: 'asc' }, refresh: true })
  const colours = groupBy(await em.find(GymColour, {}, { orderBy: { position: 'asc', id: 'asc' }, refresh: true }), (colour) => colour.gymId)
  return gyms.map(({ id, name, archived }) => ({
    id,
    name,
    archived: archived === 1,
    colours: (colours.get(id) ?? []).map((colour) => ({
      id: colour.id,
      name: colour.name,
      swatch: colour.swatch as Swatch,
      archived: colour.archived === 1,
    })),
  }))
}

const gymOf = async (em: EntityManager, id: number) => (await gymsOf(em)).find((gym) => gym.id === id)!

/** The columns of a colour as sent, at its place in the list. */
const columnsOf = ({ name, swatch, archived }: GymInput['colours'][number], position: number) => ({
  name: name.trim(),
  swatch,
  position,
  archived: archived ? 1 : 0,
})

/** Adds a gym with its colours (a name another gym of theirs has is refused by the database: the routes answer 400). */
export const addGym = (em: EntityManager, gym: GymInput) =>
  em.transactional(async (em) => {
    const id = Number(await em.insert(Gym, { name: gym.name.trim(), archived: gym.archived ? 1 : 0 }))
    for (const [position, colour] of gym.colours.entries()) await em.insert(GymColour, { gymId: id, ...columnsOf(colour, position) })
    return gymOf(em, id)
  })

/**
 * Changes the whole gym of id: its name, whether it is archived, and its colours, in the order sent; one without an id
 * is new. Every colour it has must be in the list, so none is lost to a list read before another change: 'changed' when
 * one is missing or isn't the gym's, nothing written. Null when the person has no gym of that id.
 */
export async function changeGym(em: EntityManager, id: unknown, gym: GymInput) {
  const row = rowId(id)
  if (row === undefined) return null
  return em.transactional(async (em) => {
    const stored = (await gymsOf(em)).find((gym) => gym.id === row)
    if (!stored) return null
    const sent = new Set(gym.colours.flatMap((colour) => colour.id ?? []))
    if (sent.size !== stored.colours.length || !stored.colours.every((colour) => sent.has(colour.id))) return 'changed'
    await em.nativeUpdate(Gym, { id: row }, { name: gym.name.trim(), archived: gym.archived ? 1 : 0 })
    for (const [position, colour] of gym.colours.entries()) {
      if (colour.id === undefined) await em.insert(GymColour, { gymId: row, ...columnsOf(colour, position) })
      else await em.nativeUpdate(GymColour, { id: colour.id }, columnsOf(colour, position))
    }
    return gymOf(em, row)
  })
}
