// A gym's colours as shown (More → Exercises → Gyms, the boulders on Training and in History; the rules of a gym are
// shared/training/climbs.ts).
import type { Swatch } from '../../shared/training/climbs.ts'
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
