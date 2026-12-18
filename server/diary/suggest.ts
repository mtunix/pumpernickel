// What the add sheet offers for a meal on a date, worked out from the diary: which of your foods you are likely to log
// (recent days count more, this meal counts most, foods often eaten with what is already in the meal get a lift), how
// much you usually take in that meal, and the meal's usual foods (logged on most days lately).
// Pure functions over the diary's entries; your-foods.ts reads the entries and turns food ids into foods.

/** A diary entry as the suggestions look at it; foodId null = a quick add (counts as a day the meal was eaten). */
export type Logged = {
  id: number
  date: string
  meal: string
  foodId: number | null
  amount: number | null
  portionName: string | null
  portionCount: number | null
}

export type Amount = { amount: number; portionName: string | null; portionCount: number | null }

export const windowDays = 60 // entries older than this before the date don't count
export const halfLifeDays = 14 // an entry two weeks old counts half
export const otherMealWeight = 0.15 // logged in another meal: once, for the latest time (a daily coffee doesn't flood lunch)
export const togetherWeight = 0.5 // in this meal on a day that also had a food already in it today
export const steadyCount = 3 // the last this many in the meal with the same amount: logged with one tap
export const usualDays = 28 // the usual foods: looked for in this many days before the date…
export const usualShare = 0.5 // …in at least this share of the days the meal was logged…
export const usualMin = 4 // …and on at least this many days

const dayMs = 86_400_000
export const daysBefore = (date: string, earlier: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / dayMs)
const weight = (age: number) => 0.5 ** (Math.max(0, age) / halfLifeDays)

/** Entries in the window up to the date, oldest first (as the diary orders them: by date, then id). */
function inWindow(entries: Logged[], date: string) {
  return entries
    .filter((entry) => entry.date <= date && daysBefore(date, entry.date) <= windowDays)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id))
}

/** The foods already logged in the meal on the date. */
export function loggedIn(entries: Logged[], meal: string, date: string) {
  return new Set(entries.filter((entry) => entry.date === date && entry.meal === meal && entry.foodId !== null).map((entry) => entry.foodId!))
}

/**
 * How likely each food is next in the meal on the date: every entry in the meal in the window adds its weight (halved
 * every two weeks back); the latest entry in another meal adds 0.15 of its weight; and a food that was in this meal
 * together with one already logged in it today gets 0.5 of that day's weight on top. Foods already in the meal today
 * are left out.
 */
export function mealScores(entries: Logged[], meal: string, date: string): Map<number, number> {
  const recent = inWindow(entries, date)
  const today = loggedIn(recent, meal, date)
  const scores = new Map<number, number>()
  const add = (foodId: number, value: number) => scores.set(foodId, (scores.get(foodId) ?? 0) + value)
  const elsewhere = new Map<number, number>() // the latest entry in another meal (entries are oldest first)
  for (const entry of recent) {
    if (entry.foodId === null) continue
    if (entry.meal === meal) add(entry.foodId, weight(daysBefore(date, entry.date)))
    else elsewhere.set(entry.foodId, otherMealWeight * weight(daysBefore(date, entry.date)))
  }
  for (const [foodId, value] of elsewhere) add(foodId, value)
  if (today.size) {
    for (const [day, foods] of mealDays(recent, meal)) {
      if (day === date || ![...foods].some((foodId) => today.has(foodId))) continue
      for (const foodId of foods) add(foodId, togetherWeight * weight(daysBefore(date, day)))
    }
  }
  for (const foodId of today) scores.delete(foodId)
  return scores
}

/** Food ids by score, best first; equal scores: the one logged more recently first. */
export function ranked(scores: Map<number, number>, entries: Logged[]) {
  const lastSeen = new Map<number, string>()
  for (const entry of entries) if (entry.foodId !== null && entry.date > (lastSeen.get(entry.foodId) ?? '')) lastSeen.set(entry.foodId, entry.date)
  return [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)! || (lastSeen.get(b) ?? '').localeCompare(lastSeen.get(a) ?? ''))
}

/** Per day, the foods logged in the meal. */
function mealDays(entries: Logged[], meal: string) {
  const days = new Map<string, Set<number>>()
  for (const entry of entries) {
    if (entry.meal !== meal || entry.foodId === null) continue
    const foods = days.get(entry.date) ?? new Set<number>()
    foods.add(entry.foodId)
    days.set(entry.date, foods)
  }
  return days
}

const sameAmount = (a: Amount, b: Amount) => a.amount === b.amount && a.portionName === b.portionName && a.portionCount === b.portionCount
const amountOf = (entry: Logged): Amount => ({ amount: entry.amount!, portionName: entry.portionName, portionCount: entry.portionCount })

/**
 * How each food was logged in the meal up to the date: the last amount, and steady when the last three were the
 * same amount (then it can be logged with one tap).
 */
export function mealAmounts(entries: Logged[], meal: string, date: string): Map<number, { last: Amount; steady: boolean }> {
  const amounts = new Map<number, Amount[]>()
  for (const entry of inWindow(entries, date)) {
    if (entry.meal !== meal || entry.foodId === null || entry.amount === null) continue
    amounts.set(entry.foodId, [...(amounts.get(entry.foodId) ?? []), amountOf(entry)])
  }
  return new Map(
    [...amounts].map(([foodId, list]) => {
      const last = list[list.length - 1]
      const steady = list.length >= steadyCount && list.slice(-steadyCount).every((amount) => sameAmount(amount, last))
      return [foodId, { last, steady }]
    }),
  )
}

/**
 * The meal's usual foods, each with the amount taken most often (the latest of equally frequent ones): those logged in
 * it on at least half of the days it was logged in the four weeks before the date, and on at least 4 days. Most
 * frequent first. Foods already in the meal on the date are left out; fewer than two left: none (one food is a
 * suggestion with its one-tap button).
 */
export function usualFoods(entries: Logged[], meal: string, date: string): { foodId: number; amount: Amount }[] {
  const before = entries.filter((entry) => entry.meal === meal && entry.date < date && daysBefore(date, entry.date) <= usualDays)
  const days = new Set(before.map((entry) => entry.date))
  const perFood = new Map<number, { days: Set<string>; amounts: Logged[] }>()
  for (const entry of inWindow(before, date)) {
    if (entry.foodId === null) continue
    const food = perFood.get(entry.foodId) ?? { days: new Set<string>(), amounts: [] }
    food.days.add(entry.date)
    if (entry.amount !== null) food.amounts.push(entry)
    perFood.set(entry.foodId, food)
  }
  const today = loggedIn(entries, meal, date)
  const usual = [...perFood]
    .filter(([foodId, food]) => !today.has(foodId) && food.amounts.length && food.days.size >= Math.max(usualMin, usualShare * days.size))
    .sort(([a, x], [b, y]) => y.days.size - x.days.size || a - b)
    .map(([foodId, food]) => ({ foodId, amount: mostOften(food.amounts.map(amountOf)) }))
  return usual.length >= 2 ? usual : []
}

/** The amount taken most often; of equally frequent ones the latest (amounts are oldest first). */
function mostOften(amounts: Amount[]) {
  let best = amounts[amounts.length - 1]
  let bestCount = 0
  for (let i = amounts.length - 1; i >= 0; i--) {
    const count = amounts.filter((amount) => sameAmount(amount, amounts[i])).length
    if (count > bestCount) [best, bestCount] = [amounts[i], count]
  }
  return best
}
