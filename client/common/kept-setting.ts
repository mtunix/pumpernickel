// A setting of the person's that the app shows everywhere, kept on this device: in localStorage as their own
// (person.ts), so the first render after a start, also offline, already uses the last value known. The server's is
// loaded once per start (app/app-settings.ts; the service worker keeps that answer like any other). Saving a change there
// is the caller's.
import { useSyncExternalStore } from 'react'
import { getPersonal, setPersonal } from './person.ts'

/**
 * The setting kept under `key`. `read` makes a value of the text kept (null: nothing kept, or nobody signed in) and has
 * to answer one, also for a text it can't read: the default; `write` makes the text. `apply` shows a new value outside
 * of React, before any component renders with it.
 */
export function keptSetting<T>(
  key: string,
  read: (text: string | null) => T,
  { write = String, apply }: { write?: (value: T) => string; apply?: () => void } = {},
) {
  const listeners = new Set<() => void>()
  /** The active person's as kept on this device, which needn't be the one in use (someone else was shown until now). */
  const stored = () => read(getPersonal(key))
  let current = stored()
  /** The one in use. */
  const get = () => current

  /** Uses this one from now on, and after the next start (kept also when it is in use already: it may be another person's). */
  function set(value: T) {
    setPersonal(key, write(value))
    if (value === current) return
    current = value
    apply?.()
    for (const onChange of listeners) onChange()
  }

  function subscribe(onChange: () => void) {
    listeners.add(onChange)
    return () => void listeners.delete(onChange)
  }

  /** The one in use; the component renders again when it changes. */
  const use = () => useSyncExternalStore(subscribe, get)

  return { stored, get, set, use }
}
