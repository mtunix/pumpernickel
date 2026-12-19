// The unit system the app shows (More → Settings, or the first-run setup): metric or imperial. The conversions and
// formatting are in shared/units.ts (shared with the server's messages); this keeps the setting for the whole app.
// It is loaded once per start (app/app-settings.ts) and kept in localStorage as the person's own (person.ts), so the
// first render after a start, also offline, already uses the last value known; the service worker keeps /api/settings
// like any other answer.
import { useSyncExternalStore } from 'react'
import { isUnitSystem, type UnitSystem } from '../../shared/units.ts'
import { getPersonal, setPersonal } from './person.ts'

export * from '../../shared/units.ts'

const storageKey = 'units'
const changed = new Set<() => void>()

/** The active person's kept on this device, else metric (also with nobody signed in). */
export function storedUnits(): UnitSystem {
  const value = getPersonal(storageKey)
  return isUnitSystem(value) ? value : 'metric'
}

let current: UnitSystem = storedUnits()

/** The unit system now, for code outside components (components use useUnits, which renders again on a change). */
export const getUnits = () => current

/** Shows the app in these units from now on (and after the next start). Saving it is the caller's (saveUnits). */
export function setUnits(units: UnitSystem) {
  setPersonal(storageKey, units)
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
