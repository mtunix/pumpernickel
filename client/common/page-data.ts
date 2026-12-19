import { useEffect, useRef, useState } from 'react'
import { api, withWrite } from './api.ts'
import { useOnSynced } from '../offline/status.ts'
import type { PendingWrite } from '../offline/writes.ts'

/** What a page shows from one url, and how it changes it. */
export type PageData<T> = {
  /**
   * The answer for the url asked for now. Undefined while it loads (with keep: the last answer, of another url, until
   * this url's read fails).
   */
  data: T | undefined
  /** A read for the url asked for now is on its way, nothing of it shown yet (with keep: dim the last answer). */
  loading: boolean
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
}

/**
 * Loads a url for a page (`/api/energy/2026-11-10`, `/api/exercises/3/sessions`): when the url changes, when changes
 * made offline have reached the server (useOnSynced) and after each save. Only the answer to the latest request is
 * shown, so a slower answer for a day already left (quick taps on the arrows) never replaces the day shown. A failed
 * read keeps what is shown (without a connection the status bar says so). Each read waits for the changes this hook's
 * save sent that are still on their way, and a save drops a read already on its way (read again after it), so it
 * never shows the page without them: a page may keep its own changes in its state, filled from each answer.
 *
 * url null: nothing to load yet (no exercise chosen), and the last answer is forgotten: back to the url, it shows only
 * once read afresh (the add sheet's suggestions, each time it opens). keep: show the last answer while the next one loads (searches,
 * Active/Archived), with `loading` to dim it. `beforeRead`: what to do before each read, e.g. send the reps still being
 * typed (the Training day). A failed read never rejects: it sets `failed` when there is nothing to show.
 */
export function usePageData<T>(url: string | null, options: { keep?: boolean; beforeRead?: () => void } = {}): PageData<T> {
  const [loaded, setLoaded] = useState<{ url: string; data: T }>()
  const [error, setError] = useState('')
  const [failedUrl, setFailedUrl] = useState<string>()
  const current = useRef({ url, beforeRead: options.beforeRead, request: 0 })
  current.current.url = url
  current.current.beforeRead = options.beforeRead
  const sending = useRef(new Set<Promise<unknown>>()) // this hook's saves on their way
  const reading = useRef(false) // the latest read is on its way

  function reload() {
    const { url, beforeRead } = current.current
    const request = ++current.current.request
    if (url === null) return setLoaded(undefined) // nothing to load (yet); an answer on its way is dropped, the last forgotten
    beforeRead?.()
    reading.current = true
    Promise.all(sending.current)
      .then(() => api.get<T>(url))
      .then(
        (data) => {
          if (request !== current.current.request) return
          reading.current = false
          setLoaded({ url, data })
          setFailedUrl(undefined)
        },
        () => {
          if (request !== current.current.request) return
          reading.current = false
          setFailedUrl(url)
        },
      )
  }

  useEffect(reload, [url])
  useOnSynced(reload)

  function show(write: PendingWrite) {
    setLoaded((loaded) => (loaded?.url === current.current.url ? { url: loaded.url, data: withWrite(loaded.url, loaded.data, write) } : loaded))
  }

  async function save(change: PendingWrite | Promise<unknown>, { reload: reloadAfter = true } = {}) {
    // A read on its way may have been answered before this change: dropped, and read again once the change is sent.
    if (reading.current) {
      current.current.request++
      reloadAfter = true
    }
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

  // keep: another url's answer only while this one loads; once its read failed, nothing (failed: NotLoaded)
  const data = loaded?.url === url ? loaded.data : options.keep && url !== null && failedUrl !== url ? loaded?.data : undefined
  const loading = url !== null && loaded?.url !== url && failedUrl !== url
  return { data, loading, failed: data === undefined && failedUrl === url, error, save, show, reload }
}
