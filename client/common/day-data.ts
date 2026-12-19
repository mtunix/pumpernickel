import { useEffect, useRef, useState } from 'react'
import { api } from './api.ts'
import { useOnSynced } from '../offline/status.ts'

/** What a day screen shows from one url, and how it changes it. */
export type DayData<T> = {
  /** The answer for the url asked for now. Undefined while it loads: never another date's answer. */
  data: T | undefined
  /** The read failed and there is nothing to show (offline, never loaded on this phone): show NotLoaded. */
  failed: boolean
  /** Why the last change sent with save was refused; empty once one goes through. */
  error: string
  /** Sends a change, then loads again. Resolves to whether it went through; a refused one sets error. */
  save: (request: Promise<unknown>) => Promise<boolean>
  /** Loads again, e.g. after a change sent some other way. */
  reload: () => void
  /** Shows a change on the loaded data before the server has it. */
  update: (change: (data: T) => T) => void
}

/**
 * Loads a url that names a date (`/api/energy/2026-11-10`) for a day screen: when the url changes, when changes made
 * offline have reached the server (useOnSynced) and after each save. Only the answer to the latest request is shown,
 * so a slower answer for a day already left (quick taps on the arrows) never replaces the day shown. A failed read
 * keeps what is shown (without a connection the status bar says so).
 *
 * `after`: what to wait for before each read, e.g. changes still being sent (the Training day).
 */
export function useDayData<T>(url: string, options: { after?: () => Promise<unknown> } = {}): DayData<T> {
  const [loaded, setLoaded] = useState<{ url: string; data: T }>()
  const [error, setError] = useState('')
  const [failedUrl, setFailedUrl] = useState<string>()
  const current = useRef({ url, after: options.after, request: 0 })
  current.current.url = url
  current.current.after = options.after

  function reload() {
    const { url, after } = current.current
    const request = ++current.current.request
    Promise.resolve(after?.())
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

  async function save(request: Promise<unknown>) {
    try {
      await request
      setError('')
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      reload()
    }
  }

  function update(change: (data: T) => T) {
    setLoaded((loaded) => (loaded?.url === current.current.url ? { url: loaded.url, data: change(loaded.data) } : loaded))
  }

  const data = loaded?.url === url ? loaded.data : undefined
  return { data, failed: data === undefined && failedUrl === url, error, save, reload, update }
}
