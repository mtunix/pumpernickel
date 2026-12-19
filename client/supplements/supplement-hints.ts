// Gentle timing hints for supplements, by their names in English and German (a product may be several: "Calcium + D3"):
// minerals that compete for absorption taken at the same time of day, and fat-soluble vitamins and omega-3 taken
// without a meal. Nothing is refused; the Supplements page shows them. Also the time a new supplement starts at.

type Kind = 'calcium' | 'zinc' | 'iron' | 'magnesium' | 'fatSoluble'

const patterns: [Kind, RegExp][] = [
  ['calcium', /calcium|kalzium/i],
  ['zinc', /zinc|zink/i],
  ['iron', /\biron\b|eisen/i],
  ['magnesium', /magnesium/i],
  // vitamins D, A, E, K and omega-3 (fish or krill oil)
  ['fatSoluble', /vitamin\s*[adek]\d*\b|\b[dk][23]\b|omega|fish\s*oil|fischöl|krill/i],
]

/** The pairs that compete for absorption. */
const competing: [Kind, Kind][] = [
  ['calcium', 'zinc'],
  ['calcium', 'iron'],
  ['calcium', 'magnesium'],
  ['zinc', 'iron'],
]

/** Times without a meal. */
const withoutMeal = ['waking', 'bed']

const kindsOf = (name: string) => new Set(patterns.filter(([, pattern]) => pattern.test(name)).map(([kind]) => kind))

export type Hint = { kind: 'apart'; names: [string, string] } | { kind: 'withMeal'; name: string }

/**
 * The hints for supplements at their times of day (none: any time), in their order: each one's pairs with the ones
 * after it at the same time, then whether it would be taken up better with a meal.
 */
export function timingHints(supplements: { name: string; slot?: string }[]): Hint[] {
  const timed = supplements.map((s) => ({ name: s.name, slot: s.slot ?? 'any', kinds: kindsOf(s.name) }))
  return timed.flatMap((s, i) => {
    if (s.slot === 'any') return []
    const apart = timed
      .slice(i + 1)
      .filter((other) => other.slot === s.slot && competing.some(([a, b]) => (s.kinds.has(a) && other.kinds.has(b)) || (s.kinds.has(b) && other.kinds.has(a))))
      .map((other): Hint => ({ kind: 'apart', names: [s.name, other.name] }))
    const withMeal: Hint[] = s.kinds.has('fatSoluble') && withoutMeal.includes(s.slot) ? [{ kind: 'withMeal', name: s.name }] : []
    return [...apart, ...withMeal]
  })
}

/** The time a new supplement starts at by its name: with a meal for fat-soluble ones, else apart from each other. */
export function suggestedSlot(name: string) {
  const kinds = kindsOf(name)
  if (kinds.has('fatSoluble')) return 'lunch'
  if (kinds.has('calcium')) return 'dinner'
  if (kinds.has('zinc')) return 'breakfast'
  if (kinds.has('iron')) return 'waking'
  if (kinds.has('magnesium')) return 'bed'
  return 'any'
}
