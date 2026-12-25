// The swaps made on Training on this device (TrainingPage.tsx), so that one tap undoes one, also after a reload. The
// server knows a swap only as a skip and an extra, each a change of its own; elsewhere they are undone one by one.
import { getPersonal, setPersonal } from '../common/person.ts'
import type { DayEntry } from './types.ts'

/** On date, exercise `instead` was picked for `exerciseId`. */
type Swapped = { date: string; exerciseId: number; instead: number }

const key = 'swapped'
const kept = 20 // the latest ones: a swap is hardly undone days later

function isSwap(stored: unknown): stored is Swapped {
  const swap = stored as Partial<Swapped> | null
  return typeof swap?.date === 'string' && typeof swap.exerciseId === 'number' && typeof swap.instead === 'number'
}

function swaps(): Swapped[] {
  try {
    const stored: unknown = JSON.parse(getPersonal(key) ?? '[]')
    return Array.isArray(stored) ? stored.filter(isSwap) : []
  } catch {
    return []
  }
}

/** Whether an exercise is part of a swap of that day, either way round. */
const isOf = (swap: Swapped, date: string, exerciseId: number) => swap.date === date && (swap.exerciseId === exerciseId || swap.instead === exerciseId)

/** Remembers a swap, in place of those its two exercises were part of that day (undone on another device, say). */
export function rememberSwap(swap: Swapped) {
  const others = swaps().filter((other) => !isOf(other, swap.date, swap.exerciseId) && !isOf(other, swap.date, swap.instead))
  setPersonal(key, JSON.stringify([...others, swap].slice(-kept)))
}

/**
 * Forgets the swap an exercise is part of on that day: it is undone, or the one swapped in removed, so the same exercise
 * there later is no swap's. Answers it, to remember again when that is refused.
 */
export function forgetSwap(date: string, exerciseId: number): Swapped | undefined {
  const all = swaps()
  const swap = all.find((other) => isOf(other, date, exerciseId))
  if (swap) setPersonal(key, JSON.stringify(all.filter((other) => !isOf(other, date, exerciseId))))
  return swap
}

/**
 * The exercise swapped in for a skipped one, while undoing the swap takes nothing else with it: it is on the day as an
 * extra still, without a set.
 */
export function swappedIn(date: string, skipped: DayEntry, entries: readonly DayEntry[]) {
  const swap = swaps().find((swap) => swap.date === date && swap.exerciseId === skipped.exerciseId)
  const extra = swap && entries.find((entry) => entry.exerciseId === swap.instead)
  return skipped.skipped && extra?.extra && !extra.setsDone && !extra.climbs?.length ? extra.exerciseId : undefined
}
