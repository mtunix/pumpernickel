// The unit system the app shows (More → Settings, or the first-run setup): metric or imperial. The conversions and
// formatting are in server/units.ts (shared with the server's messages); this keeps the setting for the whole app.
// It is loaded once per start (app-settings.ts) and kept in localStorage, so the first render after a start, also
// offline, already uses the last value known; the service worker keeps /api/settings like any other answer.
import { useSyncExternalStore } from 'react'
import { isUnitSystem, type UnitSystem } from '../server/units.ts'

export * from '../server/units.ts'

const storageKey = 'units'
const changed = new Set<() => void>()

function stored(): UnitSystem {
  try {
    const value = localStorage.getItem(storageKey)
    return isUnitSystem(value) ? value : 'metric'
  } catch {
    return 'metric' // storage blocked
  }
}

let current: UnitSystem = stored()

/** The unit system now, for code outside components (components use useUnits, which renders again on a change). */
export const getUnits = () => current

/** Shows the app in these units from now on (and after the next start). Saving it is the caller's (saveUnits). */
export function setUnits(units: UnitSystem) {
  try {
    localStorage.setItem(storageKey, units)
  } catch {
    // kept for this session only
  }
  if (units === current) return
  current = units
  for (const onChange of changed) onChange()
}

function subscribe(onChange: () => void) {
  changed.add(onChange)
  return () => changed.delete(onChange)
}

/** The unit system shown; the component renders again when it changes. */
export const useUnits = () => useSyncExternalStore(subscribe, getUnits)
