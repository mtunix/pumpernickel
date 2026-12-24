// The rest under way and the rest timer's setting (More → Settings), both the person's own in localStorage (person.ts):
// a reload goes on with the rest, and who the app is switched to never sees another's. The setting is loaded once per
// start (app/app-settings.ts), like the units.
import { useSyncExternalStore } from 'react'
import { getPersonal, keptOfPerson, setPersonal } from '../common/person.ts'
import { defaultRestTimer, isRestTimer, type RestTimer } from '../../shared/training/rest.ts'
import type { Rest } from './rest.ts'

const restKey = 'rest'
const settingKey = 'rest-timer'
const changed = new Set<() => void>()

function subscribe(onChange: () => void) {
  changed.add(onChange)
  return () => void changed.delete(onChange)
}

function tellAll() {
  for (const onChange of changed) onChange()
}
window.addEventListener('storage', tellAll) // (another tab changed the rest)

// The rest as last read, with the text it was read from: localStorage is asked each time, so what another tab did to it
// (a newer rest, +30 s, Skip) counts here too. Where nothing is stored (blocked, nobody signed in) it lasts for this page.
let kept: { text: string | null; rest: Rest | null } | undefined
keptOfPerson(() => (kept = undefined))

function restOf(text: string | null): Rest | null {
  try {
    const value = JSON.parse(text ?? 'null') as Rest | null
    const numbers = value && [value.exerciseId, value.startedAt, value.seconds, value.usual]
    return numbers?.every(Number.isFinite) && typeof value?.date === 'string' ? value : null
  } catch {
    return null
  }
}

/** The active person's rest under way, or null. */
export function getRest(): Rest | null {
  const text = getPersonal(restKey)
  if (!kept || kept.text !== text) kept = { text, rest: restOf(text) }
  return kept.rest
}

/** Puts a rest in place of the one under way; null: none from now on. */
export function setRest(rest: Rest | null) {
  if (rest === getRest()) return
  setPersonal(restKey, rest && JSON.stringify(rest))
  kept = { text: getPersonal(restKey), rest }
  tellAll()
}

/** Starts a rest now, in place of the one under way. */
export const startRest = (rest: Omit<Rest, 'startedAt'>) => setRest({ ...rest, startedAt: Date.now() })

/** Changes the rest given (null: ends it), unless another one (another tab's, another person's) is under way by now. */
export function changeRest(from: Rest, to: Rest | null) {
  if (getRest() === from) setRest(to)
}

/** The active person's rest under way; the component renders again when it changes. */
export const useRest = () => useSyncExternalStore(subscribe, getRest)

/** The active person's setting kept on this device, else the default. */
export function storedRestTimer(): RestTimer {
  const value = getPersonal(settingKey)
  return isRestTimer(value) ? value : defaultRestTimer
}

let current = storedRestTimer()

/** Uses this setting from now on (and after the next start). Saving it is the caller's. */
export function setRestTimer(value: RestTimer) {
  setPersonal(settingKey, value)
  if (value === current) return
  current = value
  tellAll()
}

/** The rest timer's setting; the component renders again when it changes. */
export const useRestTimer = () => useSyncExternalStore(subscribe, () => current)
