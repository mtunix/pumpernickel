// The rules of the food diary as pure functions, used by the server (diary.ts, your-foods.ts, combos.ts, items.ts) and
// the client (the entries the offline overlay shows before the server has them, and the add sheet's offline search), so
// an entry means the same on both sides. The server passes what it stores; the client what the API sent (rounded).
import { nutrientKeys, round, type Nutrients, type Portion } from '../food-data/item.ts'
import { queryWords, searchText } from '../food-data/normalize.ts'
import { t } from '../i18n/index.ts'
import { formatCount } from '../units.ts'

/** Input the user has to fix; the server answers 400 with the message. */
export class InputError extends Error {}

/** What was eaten, as on a German label: kcal and grams (unknown values of the entries count as 0). */
export type Eaten = {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fibre: number
  sugar: number
  saturatedFat: number
  salt: number
}

export const noNutrients: Eaten = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 }

export const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

/** The largest amount of a food, in g or ml, typed or worked out from portions: 100 kg or 100 l. */
export const maxAmount = 100_000

/** Whether a food can be logged, or be in a recipe or combo, with this amount: more than 0 and at most maxAmount. */
export const isAmount = (value: unknown): value is number => positive(value) && value <= maxAmount

/** What is wrong with an amount over maxAmount, in words. */
export const amountLimit = () => t().diary.amountLimit(formatCount(maxAmount))

/** An amount, typed or worked out from portions; throws an InputError when it is over the limit, or (missing) is none. */
export function checkedAmount(value: unknown, missing: string): number {
  if (typeof value === 'number' && value > maxAmount) throw new InputError(amountLimit())
  if (!positive(value)) throw new InputError(missing)
  return value
}

/** Nutrients scaled by factor (per 100 → an amount: amount / 100); unknown stays unknown. */
export function scale(nutrients: Nutrients, factor: number): Nutrients {
  return Object.fromEntries(nutrientKeys.map((key) => [key, nutrients[key] === null ? null : nutrients[key]! * factor])) as Nutrients
}

/** An entry's nutrients as the API sends them (stored unrounded): to 2 decimals. */
export function snapshot(nutrients: Nutrients): Nutrients {
  return Object.fromEntries(nutrientKeys.map((key) => [key, nutrients[key] === null ? null : round(nutrients[key]!)])) as Nutrients
}

/** The totals of a meal or day: the entries' nutrients summed (unknown counts as 0), to 1 decimal. */
export function totals(entries: { nutrients: Nutrients }[]): Eaten {
  const total = { ...noNutrients }
  for (const { nutrients } of entries) for (const key of nutrientKeys) total[key] += nutrients[key] ?? 0
  return Object.fromEntries(nutrientKeys.map((key) => [key, round(total[key], 1)])) as Eaten
}

/**
 * The amount from a body: { amount } in the food's unit, or { portionName, portionCount = 1 } with a portion of the
 * food (or, when changing an entry, the portion it was logged with even if the food no longer has it).
 */
export function amountFrom(body: Record<string, unknown>, portions: Portion[], logged?: Portion) {
  if (typeof body.portionName === 'string' && body.portionName) {
    const count = body.portionCount ?? 1
    if (!positive(count)) throw new InputError(t().diary.portions)
    const portion = portions.find((p) => p.name === body.portionName) ?? (logged?.name === body.portionName ? logged : undefined)
    if (!portion) throw new InputError(t().diary.noPortion(body.portionName))
    return { amount: checkedAmount(portion.amount * count, t().diary.portions), portionName: portion.name, portionCount: count }
  }
  return { amount: checkedAmount(body.amount, t().diary.amount), portionName: null, portionCount: null }
}

/** An amount of a food: in its unit, and the count of a portion it was entered as, if it was. */
type FoodAmount = { amount: number; portionName: string | null; portionCount: number | null }

/**
 * An amount as it was logged, to log again: what amountFrom makes of it with the portions the food has now. One whose
 * portion weighs something else by now weighs that; one whose portion is gone (renamed or removed), which logging it
 * would refuse, stays as heavy as it was, in the food's unit.
 */
export function offered({ amount, portionName, portionCount }: FoodAmount, portions: Portion[]): FoodAmount {
  if (portionName === null) return { amount, portionName, portionCount }
  const portion = portions.find(({ name }) => name === portionName)
  return portion ? { amount: portion.amount * (portionCount ?? 1), portionName, portionCount } : { amount, portionName: null, portionCount: null }
}

/** kcal from protein, carbs and fat (4/4/9 per g); null when none of them is given. */
export function kcalFromMacros(macros: { protein?: number | null; carbs?: number | null; fat?: number | null }) {
  const { protein = null, carbs = null, fat = null } = macros
  if (protein === null && carbs === null && fat === null) return null
  return Math.round(4 * (protein ?? 0) + 4 * (carbs ?? 0) + 9 * (fat ?? 0))
}

/**
 * A quick add's name (trimmed, "Quick add" when empty) and nutrients: kcal, or protein/carbs/fat to count the kcal
 * from (4/4/9) when it is left empty; the others optional.
 */
export function quickFrom(body: Record<string, unknown>) {
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : t().diary.quickAdd
  const given = (body.nutrients ?? {}) as Partial<Nutrients>
  const nutrients = {} as Nutrients
  for (const key of nutrientKeys) {
    const value = given[key] ?? null
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) throw new InputError(`${key} must be a number of 0 or more.`)
    nutrients[key] = value
  }
  if (nutrients.kcal === null) nutrients.kcal = kcalFromMacros(nutrients)
  if (nutrients.kcal === null) throw new InputError(t().diary.kcalOrMacros)
  return { name, nutrients }
}

/** What changing an entry works with: a quick add (amount null) or a food logged as an amount or a number of portions. */
export type Logged = {
  quick: boolean
  name: string
  amount: number | null
  portionName: string | null
  portionCount: number | null
  nutrients: Nutrients
  portions: Portion[] // of the food now
}

/**
 * The change PUT /api/diary/:id makes to an entry (its meal aside): a quick add takes { name?, nutrients? } (merged
 * into its own); a food takes { amount } or { portionName, portionCount? }, which scales the entry's own snapshot, so
 * a food changed since does not change the entry. Throws an InputError for what the server refuses.
 */
export function changedEntry(entry: Logged, body: Record<string, unknown>): Pick<Logged, 'name' | 'amount' | 'portionName' | 'portionCount' | 'nutrients'> {
  const { name, amount, portionName, portionCount, nutrients } = entry
  const unchanged = { name, amount, portionName, portionCount, nutrients }
  if (entry.quick) {
    if (body.name === undefined && body.nutrients === undefined) return unchanged
    return { ...unchanged, ...quickFrom({ name: body.name ?? name, nutrients: { ...nutrients, ...(body.nutrients as object) } }) }
  }
  if ((body.amount === undefined && body.portionName === undefined) || amount === null) return unchanged
  const logged = portionName ? { name: portionName, amount: amount / portionCount! } : undefined
  const changed = amountFrom(body, entry.portions, logged)
  return { name, ...changed, nutrients: scale(nutrients, changed.amount / amount) }
}

// Search of your foods and combos (the add sheet; offline on the phone from the saved lists)

/** True when every query word is in the folded text; words under 3 letters must start a word (as in the food search). */
function matches(text: string, words: string[]) {
  const tokens = text.split(' ')
  return words.every((word) => (word.length >= 3 ? text.includes(word) : tokens.some((token) => token.startsWith(word))))
}

/** What the search of your foods looks at. */
export type FoodUse = { name: string; brand: string | null; uses: number; lastUsed: string | null }

/**
 * Your foods matching the query (all when it is empty): most used first, then most recently used, then names starting
 * with the first word, then shorter names.
 */
export function findFoods<T extends FoodUse>(foods: T[], query: string): T[] {
  const words = queryWords(query)
  const first = words[0] ?? ''
  return foods
    .filter((food) => matches(searchText(`${food.name} ${food.brand ?? ''}`), words))
    .sort(
      (a, b) =>
        b.uses - a.uses ||
        (b.lastUsed ?? '').localeCompare(a.lastUsed ?? '') ||
        Number(searchText(b.name).startsWith(first)) - Number(searchText(a.name).startsWith(first)) ||
        a.name.length - b.name.length,
    )
}

/** What the search of combos looks at. */
export type ComboUse = { name: string; favourite: boolean; uses: number; lastUsed: string | null; items: { food: { name: string } }[] }

/** Combos whose name (or a food in them) has all query words: favourites, then most used, then most recent, then by name. */
export function findCombos<T extends ComboUse>(combos: T[], query: string): T[] {
  const words = queryWords(query)
  const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0) // as SQLite compares text
  return combos
    .filter((combo) => {
      const text = searchText(`${combo.name} ${combo.items.map((item) => item.food.name).join(' ')}`)
      return words.every((word) => text.includes(word))
    })
    .sort(
      (a, b) => Number(b.favourite) - Number(a.favourite) || b.uses - a.uses || (b.lastUsed ?? '').localeCompare(a.lastUsed ?? '') || byName(a.name, b.name),
    )
}
