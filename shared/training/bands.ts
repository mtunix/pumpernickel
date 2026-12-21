// Resistance bands: what makes an exercise harder without kg plates, by which bands are used. A band has a colour and
// the range of kg printed on it ("7–16 kg": the pull depends on how far it is stretched). The rules of a band as the
// server keeps it and the client's form checks it, so both refuse the same. (rules.ts ranks sets by their bands with
// combinationStrength: it imports this file, so this one doesn't import it.)

/** The colours a band can have (its swatch: client/training/bands.ts bandFills). */
export const bandColours = ['yellow', 'orange', 'red', 'green', 'blue', 'purple', 'black', 'grey'] as const
export type BandColour = (typeof bandColours)[number]

/** A band's name up to 40 characters; its kg above 0 and up to a set's kg (1,000, rules.ts setLimits); 1 to 4 of it owned; 3 in a set. */
export const bandLimits = { maxName: 40, maxKg: 1000, maxOwned: 4, perSet: 3 }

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

/** Whether value is the bands of a set: none (null, an empty list), or 1 to 3 band ids (whole numbers above 0). */
export const isBandIds = (value: unknown): value is number[] | null | undefined =>
  value === null || value === undefined || (Array.isArray(value) && value.length <= bandLimits.perSet && value.every((id) => Number.isInteger(id) && id > 0))

/** A set's bands as stored and sent: the ids sorted ascending (two reds: the red's id twice); none (null) for an empty list. */
export const bandIdsOf = (ids: readonly number[] | null | undefined): number[] | null => (ids?.length ? [...ids].sort((a, b) => a - b) : null)

/** How often each band is in a set's bands. */
function counted(ids: readonly number[]) {
  const counts = new Map<number, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return counts
}

/** Whether the bands of a set are the person's (archived ones too), each at most as often as they have it. */
export const fitsBands = (ids: readonly number[], bands: readonly Pick<Band, 'id' | 'owned'>[]) =>
  [...counted(ids)].every(([id, count]) => count <= (bands.find((band) => band.id === id)?.owned ?? 0))

/**
 * The range of a combination: the sums of its bands' ends (red 7–16 kg + blue 11–23 kg pull 18–39 kg together); null
 * for none, or one with a band not known.
 */
export function combinationRange(ids: readonly number[], bands: readonly Pick<Band, 'id' | 'minKg' | 'maxKg'>[]): { minKg: number; maxKg: number } | null {
  const used = ids.map((id) => bands.find((band) => band.id === id))
  if (!used.length || used.some((band) => !band)) return null
  return { minKg: used.reduce((sum, band) => sum + band!.minKg, 0), maxKg: used.reduce((sum, band) => sum + band!.maxKg, 0) }
}

/**
 * A combination's strength, what records rank sets with bands by: the sum of its bands' middles ((min + max) / 2: red
 * 7–16 + blue 11–23 = 11.5 + 17 = 28.5), and the sum of their upper ends (39) to break ties. From the bands as they are
 * now, so changing a band's range ranks the sets done with it anew. None, or one with a band not known: 0, like no kg.
 */
export function combinationStrength(ids: readonly number[] | null | undefined, bands: readonly Pick<Band, 'id' | 'minKg' | 'maxKg'>[]) {
  const range = combinationRange(ids ?? [], bands)
  // To the mg: kg typed in lb are kept exact, and their sums differ in the last bits (5 + 5–20 lb vs 10–25 lb).
  const mg = (kg: number) => Math.round(kg * 1e6) / 1e6
  return range ? { strength: mg((range.minKg + range.maxKg) / 2), maxKg: mg(range.maxKg) } : { strength: 0, maxKg: 0 }
}

/** Which of two combinations is stronger (> 0: a): by strength, then by upper ends (combinationStrength); 0 for a tie. */
export function compareStrength(a: readonly number[], b: readonly number[], bands: readonly Band[]) {
  const [strengthA, strengthB] = [combinationStrength(a, bands), combinationStrength(b, bands)]
  return strengthA.strength - strengthB.strength || strengthA.maxKg - strengthB.maxKg
}

/** Two lists of ids in order: by their ids one by one, the shorter first. */
function compareIds(a: readonly number[], b: readonly number[]) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]
  return a.length - b.length
}

/**
 * The ladder of bands to go up by: every combination of the bands not archived, 1 to maxBands of them, each band as
 * often as owned, as sorted ids; weakest first (combinationStrength: strength, then upper ends), equally strong ones
 * with fewer bands first, then by their ids.
 */
export function bandLadder(bands: readonly Band[], maxBands = bandLimits.perSet): number[][] {
  const inUse = bands.filter((band) => !band.archived).sort((a, b) => a.id - b.id)
  const ladder: number[][] = []
  /** Every combination that starts with chosen and goes on with the bands from index `from` on. */
  function grow(chosen: number[], from: number) {
    if (chosen.length) ladder.push(chosen)
    if (chosen.length === maxBands) return
    for (let i = from; i < inUse.length; i++) {
      const band = inUse[i]
      if (chosen.filter((id) => id === band.id).length < band.owned) grow([...chosen, band.id], i)
    }
  }
  grow([], 0)
  return ladder.sort((a, b) => compareStrength(a, b, bands) || a.length - b.length || compareIds(a, b))
}

/**
 * The next combination up the ladder from current: the first one stronger (a tie is no step up); null at the top or
 * without bands. current may hold archived bands: they count, but the next one has none.
 */
export function nextCombination(current: readonly number[], bands: readonly Band[]): number[] | null {
  return bandLadder(bands).find((rung) => compareStrength(rung, current, bands) > 0) ?? null
}
