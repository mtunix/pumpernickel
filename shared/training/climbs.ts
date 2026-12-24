// Bouldering: the gyms a person climbs in and the colours each marks its boulders with, easiest first (the only grades:
// what a colour means is the gym's); and the boulders of a session, counted per colour. The rules of both as the server
// keeps them, and the client's form, card and offline overlay use them.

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

/**
 * The boulders of one colour climbed in a session: flashes topped at the first try, sends after more than one, tries
 * not topped. A colour without any has no row.
 */
export type Climbs = { colourId: number; flashes: number; sends: number; tries: number }
export type ClimbCounts = Omit<Climbs, 'colourId'>

export const climbKinds = ['flashes', 'sends', 'tries'] as const
export type ClimbKind = (typeof climbKinds)[number]

/** The most of each kind in a colour's row. */
export const maxClimbs = 99

/** Whether value is a colour's whole row: each of the three a whole number from 0 to 99. */
export function isClimbCounts(value: unknown): value is ClimbCounts {
  if (typeof value !== 'object' || value === null) return false
  const counts = value as Record<string, unknown>
  return climbKinds.every((kind) => Number.isInteger(counts[kind]) && Number(counts[kind]) >= 0 && Number(counts[kind]) <= maxClimbs)
}

/** What was climbed in a session: its sets done, and a row per colour with any, by the colours' ids. */
export type ClimbSession = { setsDone: number; climbs: Climbs[] }

/** A session once its sets done change: one taken back (0) loses its boulders, as it does its set details. */
export const climbsWithin = (climbs: Climbs[], setsDone: number) => (setsDone >= 1 ? climbs : [])

/**
 * A session after noting a colour's row: it replaces the one before, and goes when it holds nothing. The first boulder
 * logs the session (one set); taking the last one off leaves it logged.
 */
export function withClimbs({ setsDone, climbs }: ClimbSession, { colourId, flashes, sends, tries }: Climbs): ClimbSession {
  const others = climbs.filter((row) => row.colourId !== colourId)
  if (flashes + sends + tries === 0) return { setsDone, climbs: others }
  return {
    setsDone: Math.max(setsDone, 1),
    climbs: [...others, { colourId, flashes, sends, tries }].sort((a, b) => a.colourId - b.colourId),
  }
}

/** The boulders topped, flashed or sent. */
export const topped = (counts: ClimbCounts) => counts.flashes + counts.sends

type Colours = Pick<Gym, 'colours'>

/**
 * The hardest colour of a gym among the rows with at least one flash ('flashed'), or one topped in whatever number of
 * tries ('topped'); undefined: none. Harder is later in the gym's list; colours of other gyms don't count.
 */
export function hardest(climbs: readonly Climbs[], gym: Colours, by: 'flashed' | 'topped' = 'topped'): GymColour | undefined {
  const done = new Set(climbs.filter((row) => (by === 'flashed' ? row.flashes : topped(row)) > 0).map((row) => row.colourId))
  return gym.colours.findLast((colour) => done.has(colour.id))
}

/**
 * The colour a session topped that is a new best in the gym: harder than the hardest before it (before: its id).
 * Undefined where there is no earlier one: the first session in a gym has nothing to beat yet, as with sets.
 */
export function newHardest(climbs: readonly Climbs[], gym: Colours, before: number | undefined): GymColour | undefined {
  const now = hardest(climbs, gym)
  const place = (id: number | undefined) => gym.colours.findIndex((colour) => colour.id === id)
  return now && place(before) !== -1 && place(now.id) > place(before) ? now : undefined
}

/** What was climbed before a day: the gym of the last session, and per gym its hardest colour topped (ids). */
export type ClimbedBefore = { gymId: number; hardest: { gymId: number; colourId: number }[] }

/** A colour's row with its session's date (GET /api/climbs; oldest first). */
export type DatedClimbs = Climbs & { date: string; exerciseId: number }

/** A colour's step of the pyramid: the boulders topped, and how many of them were flashed. */
export type PyramidStep = { colour: GymColour; topped: number; flashes: number }

/**
 * The pyramid of a gym: per colour the boulders topped from a date on (every session's added up), the hardest first.
 * Every colour the gym still uses has its step, an empty one too; an archived one only with boulders.
 */
export function pyramid(climbs: readonly DatedClimbs[], gym: Colours, from: string): PyramidStep[] {
  const steps = gym.colours.map((colour) => {
    const rows = climbs.filter((row) => row.colourId === colour.id && row.date >= from)
    const sum = (of: (row: Climbs) => number) => rows.reduce((total, row) => total + of(row), 0)
    return { colour, topped: sum(topped), flashes: sum((row) => row.flashes) }
  })
  return steps.filter((step) => !step.colour.archived || step.topped > 0).reverse()
}

export type ClimbRecord = { colour: GymColour; date: string }

/** A gym's records: the hardest colour flashed and the hardest topped at all, each with the date it was first done. */
export function climbRecords(climbs: readonly DatedClimbs[], gym: Colours): { flash?: ClimbRecord; send?: ClimbRecord } {
  const record = (by: 'flashed' | 'topped'): ClimbRecord | undefined => {
    const colour = hardest(climbs, gym, by)
    if (!colour) return undefined
    const dates = climbs.filter((row) => row.colourId === colour.id && (by === 'flashed' ? row.flashes : topped(row)) > 0).map((row) => row.date)
    return { colour, date: dates.reduce((first, date) => (date < first ? date : first)) }
  }
  const [flash, send] = [record('flashed'), record('topped')]
  return { ...(flash && { flash }), ...(send && { send }) }
}
