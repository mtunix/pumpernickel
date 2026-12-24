// Gyms and boulders as shown (More → Exercises → Gyms, the session on Training; their rules are
// shared/training/climbs.ts): how a colour looks, which gym a session's card shows, what was climbed in short.
import { type ClimbedBefore, type Climbs, type Gym, hardest, newHardest, type Swatch, topped } from '../../shared/training/climbs.ts'
import { getT } from '../i18n/index.ts'
import { bandFills } from './bands.ts'

/** The fill of a colour's swatch, the same in every theme and mode, outlined as a band's is (bands.ts bandOutline). */
export const swatchFills: Record<Swatch, string> = {
  ...bandFills,
  white: '#fafafa',
  pink: '#ec4899',
  turquoise: '#2dd4bf',
  brown: '#92400e',
}

/** A colour's name; an archived one says so when another of the gym's colours has the same name: "Blue (archived)". */
export const colourLabel = <C extends { name: string; archived: boolean }>(colour: C, colours: readonly C[]) =>
  colour.archived && colours.filter((other) => other.name.trim() === colour.name).length > 1 ? getT().exercises.gyms.archivedColour(colour.name) : colour.name

/** The gyms a session's card offers: those not archived, and any it has boulders of. */
export const gymsOffered = (gyms: readonly Gym[], climbs: readonly Climbs[]) => gyms.filter((gym) => !gym.archived || climbedIn(gym, climbs))

const climbedIn = (gym: Gym, climbs: readonly Climbs[]) => gym.colours.some((colour) => climbs.some((row) => row.colourId === colour.id))

/** The gym a session's card starts with: the one climbed in that day, else the last session's, else the first. */
export function gymShown(gyms: readonly Gym[], climbs: readonly Climbs[], before: ClimbedBefore | undefined): Gym | undefined {
  const offered = gymsOffered(gyms, climbs)
  return offered.find((gym) => climbedIn(gym, climbs)) ?? offered.find((gym) => gym.id === before?.gymId) ?? offered[0]
}

/** The colour (of any gym) today's boulders are a new best with; undefined: none. */
export function newBestOf(gyms: readonly Gym[], climbs: readonly Climbs[], before: ClimbedBefore | undefined) {
  for (const gym of gyms) {
    const colour = newHardest(climbs, gym, before?.hardest.find(({ gymId }) => gymId === gym.id)?.colourId)
    if (colour) return colour
  }
  return undefined
}

/**
 * A session's boulders in short: "9 topped, hardest Blue", "3 tried"; "" for none. Climbed in several gyms, a part per
 * gym, since their colours don't compare: "Hall: 5 topped, hardest Green · Cellar: 1 tried".
 */
export function climbsText(climbs: readonly Climbs[], gyms: readonly Gym[]) {
  if (!climbs.length) return ''
  const t = getT().training.climbs
  const inGyms = gyms.filter((gym) => climbedIn(gym, climbs))
  if (inGyms.length < 2) return inOneGym(climbs, inGyms[0])
  return inGyms
    .map((gym) => {
      const own = climbs.filter((row) => gym.colours.some((colour) => colour.id === row.colourId))
      return t.inGym(gym.name, inOneGym(own, gym))
    })
    .join(' · ')
}

/** gym undefined: not loaded, so without its hardest colour. */
function inOneGym(climbs: readonly Climbs[], gym: Gym | undefined) {
  const t = getT().training.climbs
  const tops = climbs.reduce((sum, row) => sum + topped(row), 0)
  if (!tops) return t.tried(climbs.reduce((sum, row) => sum + row.tries, 0))
  const colour = gym && hardest(climbs, gym)
  return colour ? t.topped(tops, colourLabel(colour, gym.colours)) : t.topped(tops)
}
