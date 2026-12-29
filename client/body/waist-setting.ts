// How often the person wants to be asked for the waist, if at all (More → Settings, also asked in the setup): their own,
// in localStorage (person.ts), so that Today shows the right fields at once, also offline. The setting is loaded once
// per start (app/app-settings.ts), like the units.
import { useSyncExternalStore } from 'react'
import { defaultWaistEvery, isWaistEvery, type WaistEvery } from '../../shared/waist.ts'
import { getPersonal, setPersonal } from '../common/person.ts'

const settingKey = 'waist-every'
const changed = new Set<() => void>()

function subscribe(onChange: () => void) {
  changed.add(onChange)
  return () => void changed.delete(onChange)
}

/** The active person's setting kept on this device ("off": not measured), else the default. */
export function storedWaistEvery(): WaistEvery {
  const text = getPersonal(settingKey)
  const value = text === 'off' ? null : Number(text)
  return isWaistEvery(value) ? value : defaultWaistEvery
}

let current = storedWaistEvery()

/** Uses this setting from now on (and after the next start). Saving it is the caller's. */
export function setWaistEvery(value: WaistEvery) {
  setPersonal(settingKey, value === null ? 'off' : String(value))
  if (value === current) return
  current = value
  for (const onChange of changed) onChange()
}

/** Every how many days the person is asked for the waist, null: never; the component renders again when it changes. */
export const useWaistEvery = () => useSyncExternalStore(subscribe, () => current)
