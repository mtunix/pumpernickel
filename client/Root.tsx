import { App } from './App.tsx'
import { useAccount } from './account.ts'
import { usePathname } from './router.ts'
import { InvitePage } from './signin/InvitePage.tsx'
import { LinkPage } from './signin/LinkPage.tsx'
import { ResetPage } from './signin/ResetPage.tsx'
import { SetupPage } from './signin/SetupPage.tsx'
import { SignInPage } from './signin/SignInPage.tsx'

/**
 * The page: the admin's setup link, a sign-in link, an invite and a reset link at their addresses, whoever is signed
 * in; else the app for the
 * person signed in on this device (account.ts), or the sign-in page while nobody is; nothing while that is being asked
 * at the first start.
 */
export function Root() {
  const account = useAccount()
  const path = usePathname()
  if (path === '/setup/admin') return <SetupPage />
  if (path === '/login/link') return <LinkPage />
  if (path === '/invite') return <InvitePage />
  if (path === '/reset') return <ResetPage />
  if (account.status === 'starting') return null
  if (account.status === 'signedOut') return <SignInPage previous={account.previous} refused={account.refused} />
  // Another person: the whole app anew, so no page keeps what it loaded for the one before.
  return <App key={account.me.id} />
}
