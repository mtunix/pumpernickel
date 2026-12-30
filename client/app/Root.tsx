import { Suspense } from 'react'
import { Button } from '@/components/ui/button'
import { App } from './App.tsx'
import { cancelAdding, useAccount } from '../accounts/account.ts'
import { standalone } from '../common/standalone.ts'
import { useT } from '../i18n/index.ts'
import { InvitePage, LinkPage, ResetPage, SetupPage, SignInPage } from './pages.ts'
import { usePathname } from './router.ts'
import { SignInFrame } from '../accounts/signin/Frame.tsx'
import { SignedOutPage } from '../accounts/Switcher.tsx'

/**
 * The page: the admin's setup link, a sign-in link, an invite and a reset link at their addresses, whoever is signed
 * in; else the app for the person using the app on this device (accounts/account.ts), or while nobody is the device's
 * other people to pick from (accounts/Switcher.tsx) or the sign-in page; nothing while that is being asked at the first
 * start. The pages but the app's start page are loaded when first shown (pages.ts): nothing until then.
 */
export function Root() {
  return (
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  )
}

function Page() {
  const account = useAccount()
  const path = usePathname()
  const t = useT()
  // Without a server nobody signs in: no link leads to those pages, and the person is known once the app answers.
  if (standalone) {
    if (account.status === 'signedOut') return <NoAnswer />
    return account.status === 'signedIn' ? <App key={account.me.id} /> : null
  }
  if (path === '/setup/admin') return <SetupPage />
  if (path === '/login/link') return <LinkPage />
  if (path === '/invite') return <InvitePage />
  if (path === '/reset') return <ResetPage />
  if (account.status === 'starting') return null
  // Nobody using the app: the device's people to pick from (the account switcher), or the sign-in page.
  if (account.status === 'signedOut') return <SignedOutPage previous={account.previous} refused={account.refused} adding={account.adding} />
  // The switcher's "Add person": the sign-in page, the person using the app staying signed in.
  if (account.adding)
    return <SignInPage adding={account.me.displayName} back={{ label: t.account.switcher.backTo(account.me.displayName), onClick: cancelAdding }} />
  // Another person: the whole app anew, so no page keeps what it loaded for the one before.
  return <App key={account.me.id} />
}

/** In the app without a server: the first question of a first start failed, though the database is open (else standalone/Cover.tsx says why not). */
function NoAnswer() {
  const t = useT().standalone.cannotStart
  return (
    <SignInFrame title={t.title} description={t.other}>
      <Button className="h-11" onClick={() => location.reload()}>
        {t.again}
      </Button>
    </SignInFrame>
  )
}
