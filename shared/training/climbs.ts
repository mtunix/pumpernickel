// Bouldering: the gyms a person climbs in and the colours each marks its boulders with, easiest first (the only grades:
// what a colour means is the gym's). The rules of a gym as the server keeps it and the client's form checks it, so both
// refuse the same.

/** How a gym's colour can look (its swatch: client/training/gyms.ts swatchFills); its name is the person's. */
export const swatches = ['white', 'yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'turquoise', 'green', 'brown', 'grey', 'black'] as const
export type Swatch = (typeof swatches)[number]

/** A gym's and a colour's name up to 40 characters; 1 to 20 colours a gym, archived ones too. */
export const gymLimits = { maxName: 40, maxColours: 20 }

/** A colour of a gym as the API sends it; archived: no longer in the gym, kept for the boulders climbed. */
export type GymColour = { id: number; name: string; swatch: Swatch; archived: boolean }

/** A gym as the API sends it: its colours easiest first, archived ones too, in their place. */
export type Gym = { id: number; name: string; archived: boolean; colours: GymColour[] }

/** A gym as it is sent to be added or changed: the whole list of colours in its order, a new one without an id. */
export type GymInput = { name: string; archived?: boolean; colours: { id?: number; name: string; swatch: Swatch; archived?: boolean }[] }

const isName = (value: unknown): value is string => typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= gymLimits.maxName
const isArchived = (value: unknown) => value === undefined || typeof value === 'boolean'
const allDifferent = (values: unknown[]) => new Set(values).size === values.length

function isColour(value: unknown): value is GymInput['colours'][number] {
  if (typeof value !== 'object' || value === null) return false
  const { id, name, swatch, archived } = value as Record<string, unknown>
  return (id === undefined || Number.isInteger(id)) && isName(name) && swatches.includes(swatch as Swatch) && isArchived(archived)
}

/** The name two of the colours in use have; undefined: each has its own. An archived colour's name can be used again. */
export function nameTwice(colours: readonly { name: string; archived?: boolean }[]): string | undefined {
  const names = colours.filter((colour) => !colour.archived).map((colour) => colour.name.trim())
  return names.find((name, i) => name !== '' && names.indexOf(name) < i)
}

/**
 * Whether value is a gym to store: a name (trimmed, 1–40 characters) and 1 to 20 colours, each with a name no other
 * colour in use has (an archived one's is free again) and a swatch (two may look the same: blue and dark blue);
 * archived or not, both.
 */
export function isGym(value: unknown): value is GymInput {
  if (typeof value !== 'object' || value === null) return false
  const { name, archived, colours } = value as Record<string, unknown>
  if (!isName(name) || !isArchived(archived) || !Array.isArray(colours)) return false
  return (
    colours.length >= 1 &&
    colours.length <= gymLimits.maxColours &&
    colours.every(isColour) &&
    nameTwice(colours) === undefined &&
    allDifferent(colours.flatMap((colour) => (colour.id === undefined ? [] : [colour.id])))
  )
}
