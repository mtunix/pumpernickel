// Resistance bands: what makes an exercise harder without kg plates, by which bands are used. A band has a colour and
// the range of kg printed on it ("7–16 kg": the pull depends on how far it is stretched). The rules of a band as the
// server keeps it and the client's form checks it, so both refuse the same.
import { setLimits } from './rules.ts'

/** The colours a band can have (its swatch: client/training/bands.ts bandFills). */
export const bandColours = ['yellow', 'orange', 'red', 'green', 'blue', 'purple', 'black', 'grey'] as const
export type BandColour = (typeof bandColours)[number]

/** A band's name up to 40 characters; its kg above 0 and up to a set's kg (1,000); 1 to 4 of it owned. */
export const bandLimits = { maxName: 40, maxKg: setLimits.maxKg, maxOwned: 4 }

/** A band as the API sends it: kg stored (lb only shown), archived ones kept for the sets done with them. */
export type Band = { id: number; name: string; colour: BandColour; minKg: number; maxKg: number; owned: number; archived: boolean }

/** A band as it is sent to be added or changed (archived left out: as it is, or not archived for a new one). */
export type BandInput = Omit<Band, 'id' | 'archived'> & { archived?: boolean }

export const isBandColour = (value: unknown): value is BandColour => bandColours.includes(value as BandColour)

/** One end of a band's range: a number above 0 and up to bandLimits.maxKg. */
const isBandKg = (value: unknown): value is number => typeof value === 'number' && value > 0 && value <= bandLimits.maxKg

/** A band's range: both ends above 0 and up to bandLimits.maxKg, the lower one not above the upper one. */
export const isBandRange = (minKg: unknown, maxKg: unknown) => isBandKg(minKg) && isBandKg(maxKg) && minKg <= maxKg

/** How many of a band one owns: a whole number from 1 to 4. */
export const isOwnedCount = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= bandLimits.maxOwned

/** A band's name: 1 to 40 characters once trimmed. */
export const isBandName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= bandLimits.maxName

/** Whether value is a band to store: a name (trimmed, 1–40 characters), a colour, a range, how many, archived or not. */
export function isBand(value: unknown): value is BandInput {
  if (typeof value !== 'object' || value === null) return false
  const { name, colour, minKg, maxKg, owned, archived } = value as Record<string, unknown>
  return (
    isBandName(name) && isBandColour(colour) && isBandRange(minKg, maxKg) && isOwnedCount(owned) && (archived === undefined || typeof archived === 'boolean')
  )
}
