// What the status bar shows: offline / saved data, writes waiting to sync, a failed one, a new version.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { keptOfPerson } from '../common/person.ts'

export type FailedWrite = { seq: number; label: string; error: string }

/** A change that was given up without a page to hear of it: what was asked (writes.ts labelOf names it), and why, if it was refused. */
export type LostWrite = { method: string; url: string; body?: string; why?: string }

export type Status = {
  online: boolean // the browser's guess (navigator.onLine) or the last request failing for lack of a network
  stale: boolean // the last data came from the phone's saved copy, not the server
  pending: number // writes waiting to be sent
  syncing: boolean
  failed: FailedWrite | null // the server refused a queued write; the queue waits until it is discarded or retried
  lost: readonly LostWrite[] // the app without a server: changes a closed page left that can't be made (standalone/unanswered.ts)
  updateReady: boolean // a new version of the app is installed and waits for a reload
}

let status: Status = {
  online: typeof navigator === 'undefined' || navigator.onLine !== false,
  stale: false,
  pending: 0,
  syncing: false,
  failed: null,
  lost: [],
  updateReady: false,
}
const listeners = new Set<() => void>()
const syncedListeners = new Set<() => void>()

export function getStatus() {
  return status
}

export function setStatus(patch: Partial<Status>) {
  if (Object.entries(patch).every(([key, value]) => status[key as keyof Status] === value)) return
  status = { ...status, ...patch }
  for (const listener of listeners) listener()
}

keptOfPerson(() => setStatus({ stale: false })) // (whether the last answer shown was a saved one)

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useStatus() {
  return useSyncExternalStore(subscribe, getStatus)
}

/** Tells the pages that queued writes reached the server, or the connection is back (so they load the real data). */
export function notifySynced() {
  for (const listener of syncedListeners) listener()
}

/** The same outside React (main.tsx). */
export function onSynced(listener: () => void) {
  syncedListeners.add(listener)
}

/** Runs reload whenever queued writes have reached the server or the connection is back (notifySynced). */
export function useOnSynced(reload: () => void) {
  const latest = useRef(reload)
  latest.current = reload
  useEffect(() => {
    const listener = () => latest.current()
    syncedListeners.add(listener)
    return () => void syncedListeners.delete(listener)
  }, [])
}
