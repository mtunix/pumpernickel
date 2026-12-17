import { App } from './App.tsx'
import { useAccount } from './account.ts'

/** The page: the app for the person signed in on this device (account.ts); nothing while that is being asked. */
export function Root() {
  const account = useAccount()
  if (account.status === 'starting') return null
  // Another person: the whole app anew, so no page keeps what it loaded for the one before.
  return <App key={account.status === 'signedIn' ? account.me.id : ''} />
}
