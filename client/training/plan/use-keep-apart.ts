import { useEffect, useRef, useState } from 'react'
import { api, isSavedCopy } from '../../common/api.ts'
import type { PageData } from '../../common/page-data.ts'
import type { Holiday } from '../types.ts'

/** The switches of an exercise a holiday keeps apart that the holidays may not say yet. */
type Switching = { sent?: { apart: boolean; number: number }; done?: { apart: boolean; before: Holiday[] | undefined } }

/**
 * What the holiday shown keeps apart, and the switch for it. `apart` is shown on its entries and in its list alike: what
 * the holidays say, with the switches they may not say yet laid over it. save: the entries' (it says why one is refused).
 */
export function useKeepApart(holidays: PageData<Holiday[]>, shown: Holiday | undefined, save: PageData<unknown>['save']) {
  // The keep-apart switches, by holiday and exercise ("3/2"), laid over what the holidays say. sent: the latest one on
  // its way (numbered: only that one's answer ends it); refused, it goes at once. done: the last one the server has,
  // until the holidays are read after it (before: those shown when it was done).
  const [switching, setSwitching] = useState<Record<string, Switching>>({})
  const switches = useRef(0)
  const lastSwitch = useRef<Record<string, Promise<unknown>>>({}) // of each: its next one is sent after it, so the last tap counts
  const holidaysShown = useRef(holidays.data)
  holidaysShown.current = holidays.data

  /** What a holiday keeps apart as shown: what the holidays say, with the switches on their way laid over it. */
  function apartOf(holiday: Holiday) {
    const apart = new Set(holiday.apart)
    for (const [key, { sent, done }] of Object.entries(switching)) {
      const [holidayId, exerciseId] = key.split('/').map(Number)
      const change = sent ?? (done && notReadSince(done.before) ? done : undefined)
      if (holidayId !== holiday.id || !change) continue
      if (change.apart) apart.add(exerciseId)
      else apart.delete(exerciseId)
    }
    return [...apart]
  }

  /** Whether the server's holidays are not read since these were: the same are shown, or only the phone's saved copy. */
  function notReadSince(before: Holiday[] | undefined) {
    return before === holidays.data || isSavedCopy(holidays.data)
  }

  // Once read from the server a switch is done with, so what the holidays say later shows, whoever changed it.
  useEffect(() => {
    if (isSavedCopy(holidays.data)) return
    setSwitching((last) => {
      const entries = Object.entries(last)
      if (!entries.some(([, { done }]) => done && done.before !== holidays.data)) return last
      return Object.fromEntries(
        entries
          .map(([key, { sent, done }]) => [key, { sent, done: done?.before === holidays.data ? done : undefined }] as const)
          .filter(([, { sent, done }]) => sent || done),
      )
    })
  }, [holidays.data])

  /**
   * Keeps an exercise apart on the holiday shown, or no longer: one switch per exercise, shown at once on every entry
   * of it and in the holiday's list (apartOf). The holidays are read again once it and the others on their way are
   * through (their save), so what shows then is what the server ended with; a refusal says why at the top.
   */
  async function keepApart(exerciseId: number, apart: boolean) {
    if (!shown) return
    const key = `${shown.id}/${exerciseId}`
    const url = `/api/holidays/${shown.id}/apart/${exerciseId}`
    const number = ++switches.current
    setSwitching((last) => ({ ...last, [key]: { ...last[key], sent: { apart, number } } }))
    const send = () => (apart ? api.put(url, undefined) : api.delete(url))
    const request = (lastSwitch.current[key] ?? Promise.resolve()).then(send)
    lastSwitch.current[key] = request.catch(() => {}) // (refused: the next one is sent all the same)
    void holidays.save(request)
    const ok = await save(request, { reload: false })
    const before = holidaysShown.current // (the read after it is still on its way)
    setSwitching((last) => {
      const { sent, done } = last[key] ?? {}
      return { ...last, [key]: { sent: sent?.number === number ? undefined : sent, done: ok ? { apart, before } : done } }
    })
  }

  return { apart: shown && apartOf(shown), keepApart }
}
