// Who is signed in on this device, as the server says (GET /api/me), and so what the page shows (Root.tsx): the app
// with that person's data (offline/person-data.ts), or, with nobody, the sign-in page. A start shows the person of the
// last start at once (also offline) and asks the server meanwhile.
import { useSyncExternalStore } from 'react'
import { HttpError, json, send } from './offline/http.ts'
import { showDataOf } from './offline/person-data.ts'
import { activePerson, type Me } from './person.ts'

export type { Me }

export type Account =
  /** Nobody known on this device yet: asking the server. */
  | { status: 'starting' }
  | { status: 'signedIn'; me: Me }
  /** Nobody signed in, or the server can't be asked and nobody was signed in at the last start. */
  | { status: 'signedOut' }

let account: Account = { status: 'starting' }
const changed = new Set<() => void>()

function set(next: Account) {
  account = next
  for (const onChange of changed) onChange()
}

export const getAccount = () => account

function subscribe(onChange: () => void) {
  changed.add(onChange)
  return () => changed.delete(onChange)
}

/** The account; the component renders again when it changes. */
export const useAccount = () => useSyncExternalStore(subscribe, getAccount)

/** The person signed in now, or undefined. */
export const useMe = () => {
  const now = useAccount()
  return now.status === 'signedIn' ? now.me : undefined
}

/** Shows me's data and the app. */
async function show(me: Me) {
  await showDataOf(me)
  set({ status: 'signedIn', me })
}

/**
 * Asks the server who is signed in (GET /api/me, as nobody in particular) and shows it. Without an answer the page
 * stays as it is (the person of the last start, offline).
 */
export async function checkMe() {
  try {
    await show(await json<Me>(await send('GET', '/api/me', undefined, undefined, null)))
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) {
      await showDataOf(null)
      set({ status: 'signedOut' })
    } else if (account.status === 'starting') set({ status: 'signedOut' })
  }
}

/** At start (main.tsx): the person of the last start at once, then the server's answer. */
export async function startAccount() {
  const stored = activePerson()
  if (stored) await show(stored)
  await checkMe()
}

/** For tests: as before a start. */
export function resetAccount() {
  account = { status: 'starting' }
}
