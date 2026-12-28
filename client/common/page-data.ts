import { useEffect, useRef, useState } from 'react'
import { api, isSavedCopy, withWrite } from './api.ts'
import { useOnSynced } from '../offline/status.ts'
import type { PendingWrite } from '../offline/writes.ts'
import { copyBehind, copyCurrent } from './saved-copies.ts'
import { useWaits } from './Together.tsx'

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
  /**
   * Why the last read failed, in the server's words or the app's (no connection and nothing saved); empty once one
   * goes through. For a page that says so while it goes on showing what it has.
   */
  readError: string
  /** Why the last change sent with save was refused; empty once one goes through, or with clearError. */
  error: string
  /** Forgets error: a page that does something else than save starts it with this. */
  clearError: () => void
  /**
   * Sends a change, then loads again (on a refusal always; else unless reload is false). A queueable change (a
   * PendingWrite, offline/writes.ts) is shown at once as the overlay shows it and sent through the queue; a promise is
   * a change sent some other way. Resolves to whether it went through; a refused one sets error. answer: the change's
   * answer is what the url answers now, so it is shown as it is, and not read again. Without reading again, the url is
   * read in the background once the changes have settled, for the phone's saved copy only (saved-copies.ts).
   */
  save: (change: PendingWrite | Promise<unknown>, options?: { reload?: boolean; answer?: boolean }) => Promise<boolean>
  /**
   * Shows a queueable change on the loaded data before the server has it, sent some other way (Today's save) or later
   * (reps being typed). A read already on its way is answered without it: it is laid over that answer too.
   */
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
 * typed (the Training day). pollMs: how long after an answer to read again (undefined: not), e.g. while an import runs; a
 * poll that fails is tried again as long after. A failed read never rejects: it sets `readError`, and `failed` when there
 * is nothing to show.
 *
 * In a Together (Today) it is waited for, before that shows its parts.
 *
 * A form keeps what is typed apart from the answer, over it (More → Profile), so that reading again never undoes it.
 */
export function usePageData<T>(
  url: string | null,
  options: { keep?: boolean; beforeRead?: () => void; pollMs?: (data: T) => number | undefined } = {},
): PageData<T> {
  const [loaded, setLoaded] = useState<{ url: string; data: T }>()
  const [error, setError] = useState('')
  const [failure, setFailure] = useState<{ url: string; message: string }>()
  const failedUrl = failure?.url
  const current = useRef({ url, loaded, options, request: 0 })
  Object.assign(current.current, { url, loaded, options })
  const sending = useRef(new Set<Promise<unknown>>()) // this hook's saves on their way
  const reading = useRef(false) // the latest read is on its way
  const shownMeanwhile = useRef<PendingWrite[]>([]) // by show since then: the answer to come lacks them
  const poll = useRef<{ on: boolean; timer?: ReturnType<typeof setTimeout> }>({ on: false }) // on: the page is there

  /** An answer of url to show. */
  function answered(url: string, data: T) {
    setLoaded({ url, data })
    setFailure(undefined)
    pollAfter(data)
  }

  function pollAfter(data: T) {
    clearTimeout(poll.current.timer)
    const ms = current.current.options.pollMs?.(data)
    if (ms !== undefined && poll.current.on) poll.current.timer = setTimeout(reload, ms)
  }

  function reload() {
    const { url, options } = current.current
    const request = ++current.current.request
    clearTimeout(poll.current.timer)
    if (url === null) return setLoaded(undefined) // nothing to load (yet); an answer on its way is dropped, the last forgotten
    options.beforeRead?.()
    reading.current = true
    shownMeanwhile.current = []
    Promise.all(sending.current)
      .then(() => api.get<T>(url))
      .then(
        (data) => {
          if (request !== current.current.request) return
          reading.current = false
          if (!isSavedCopy(data)) copyCurrent(url)
          answered(
            url,
            shownMeanwhile.current.reduce((data, write) => withWrite(url, data, write), data),
          )
        },
        (error: Error) => {
          if (request !== current.current.request) return
          reading.current = false
          setFailure({ url, message: error.message })
          const { loaded } = current.current
          if (loaded?.url === url) pollAfter(loaded.data)
        },
      )
  }

  useEffect(() => {
    poll.current.on = true
    reload()
    return () => {
      poll.current.on = false
      clearTimeout(poll.current.timer)
    }
  }, [url])
  useOnSynced(reload)

  function show(write: PendingWrite) {
    if (reading.current) shownMeanwhile.current.push(write)
    setLoaded((loaded) => (loaded?.url === current.current.url ? { url: loaded.url, data: withWrite(loaded.url, loaded.data, write) } : loaded))
  }

  async function save(change: PendingWrite | Promise<unknown>, { answer = false, reload: reloadAfter = !answer }: { reload?: boolean; answer?: boolean } = {}) {
    const { url } = current.current
    let saved = false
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
      const data = await request
      setError('')
      saved = true
      if (answer && url !== null && url === current.current.url) answered(url, data as T)
      return true
    } catch (e) {
      setError((e as Error).message)
      reloadAfter = true
      return false
    } finally {
      sending.current.delete(sent)
      if (reloadAfter) reload()
      // (a queueable change says itself which copies lack it)
      if (saved && change instanceof Promise && url !== null && !(reloadAfter && url === current.current.url)) copyBehind(url)
    }
  }

  // keep: another url's answer only while this one loads; once its read failed, nothing (failed: NotLoaded)
  const data = loaded?.url === url ? loaded.data : options.keep && url !== null && failedUrl !== url ? loaded?.data : undefined
  const loading = url !== null && loaded?.url !== url && failedUrl !== url
  useWaits(loading)
  const readError = failure && failedUrl === url ? failure.message : ''
  return { data, loading, failed: data === undefined && failedUrl === url, readError, error, clearError: () => setError(''), save, show, reload }
}
