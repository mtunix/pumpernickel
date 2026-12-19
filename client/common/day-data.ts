import { useEffect, useRef, useState } from 'react'
import { api, withWrite } from './api.ts'
import { useOnSynced } from '../offline/status.ts'
import type { PendingWrite } from '../offline/writes.ts'

/** What a day screen shows from one url, and how it changes it. */
export type DayData<T> = {
  /** The answer for the url asked for now. Undefined while it loads: never another date's answer. */
  data: T | undefined
  /** The read failed and there is nothing to show (offline, never loaded on this phone): show NotLoaded. */
  failed: boolean
  /** Why the last change sent with save was refused; empty once one goes through. */
  error: string
  /**
   * Sends a change, then loads again (on a refusal always; else unless reload is false). A queueable change (a
   * PendingWrite, offline/writes.ts) is shown at once as the overlay shows it and sent through the queue; a promise is
   * a change sent some other way. Resolves to whether it went through; a refused one sets error.
   */
  save: (change: PendingWrite | Promise<unknown>, options?: { reload?: boolean }) => Promise<boolean>
  /** Shows a queueable change on the loaded data before the server has it, sent some other way (Today's save). */
  show: (write: PendingWrite) => void
  /** Loads again, e.g. after a change sent some other way. */
  reload: () => void
  /** Shows a change on the loaded data before the server has it. */
  update: (change: (data: T) => T) => void
}

/**
 * Loads a url that names a date (`/api/energy/2026-11-10`) for a day screen: when the url changes, when changes made
 * offline have reached the server (useOnSynced) and after each save. Only the answer to the latest request is shown,
 * so a slower answer for a day already left (quick taps on the arrows) never replaces the day shown. A failed read
 * keeps what is shown (without a connection the status bar says so). Each read waits for the changes this hook's
 * save sent that are still on their way, so it never shows the day without them.
 *
 * `beforeRead`: what to do before each read, e.g. send the reps still being typed (the Training day). `after`: what to
 * wait for before each read, e.g. changes still being sent some other way.
 */
export function useDayData<T>(url: string, options: { after?: () => Promise<unknown>; beforeRead?: () => void } = {}): DayData<T> {
  const [loaded, setLoaded] = useState<{ url: string; data: T }>()
  const [error, setError] = useState('')
  const [failedUrl, setFailedUrl] = useState<string>()
  const current = useRef({ url, after: options.after, beforeRead: options.beforeRead, request: 0 })
  current.current.url = url
  current.current.after = options.after
  current.current.beforeRead = options.beforeRead
  const sending = useRef(new Set<Promise<unknown>>()) // this hook's saves on their way

  function reload() {
    const { url, after, beforeRead } = current.current
    const request = ++current.current.request
    beforeRead?.()
    Promise.all([after?.(), ...sending.current])
      .then(() => api.get<T>(url))
      .then(
        (data) => {
          if (request !== current.current.request) return
          setLoaded({ url, data })
          setFailedUrl(undefined)
        },
        () => request === current.current.request && setFailedUrl(url),
      )
  }

  useEffect(reload, [url])
  useOnSynced(reload)

  function show(write: PendingWrite) {
    setLoaded((loaded) => (loaded?.url === current.current.url ? { url: loaded.url, data: withWrite(loaded.url, loaded.data, write) } : loaded))
  }

  async function save(change: PendingWrite | Promise<unknown>, { reload: reloadAfter = true } = {}) {
    let request: Promise<unknown>
    if (change instanceof Promise) request = change
    else {
      show(change)
      request = api.send(change)
    }
    const sent = request.catch(() => {})
    sending.current.add(sent)
    try {
      await request
      setError('')
      return true
    } catch (e) {
      setError((e as Error).message)
      reloadAfter = true
      return false
    } finally {
      sending.current.delete(sent)
      if (reloadAfter) reload()
    }
  }

  function update(change: (data: T) => T) {
    setLoaded((loaded) => (loaded?.url === current.current.url ? { url: loaded.url, data: change(loaded.data) } : loaded))
  }

  const data = loaded?.url === url ? loaded.data : undefined
  return { data, failed: data === undefined && failedUrl === url, error, save, show, reload, update }
}
