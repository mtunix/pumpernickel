import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ask, setUpWithPasskey, signedIn, startOidc, type Me } from '../account.ts'
import { ErrorLine } from '../../common/ErrorLine.tsx'
import { useT } from '../../i18n/index.ts'
import { NameFields, NewPasswordFields, Note, SignInFrame, type Names } from './Frame.tsx'
import { LinkProblem, openApp, OtherWay, useLinkPage } from './link-page.tsx'
import { PasskeyOutcome, PasskeysElsewhere } from './Passkey.tsx'

/**
 * /setup/admin?token=…: the admin's setup link from the server's log (server/auth/setup.ts). Asks the link's admin
 * (GET /api/auth/setup) to fill in the name; username, display name and a password (twice) claim them, and sign them
 * in. A field the server refuses leaves the link usable; a link that doesn't work (used, expired, unknown) or a setup
 * that is done says so, with what to do. With the OIDC provider set up, "Set up with …" claims the admin with their
 * provider's login instead (the username and name come from it); with PASSWORD_LOGIN=false that is the only way. With
 * passkeys, "Set up with a passkey" claims them with the username and display name and a new passkey instead.
 */
export function SetupPage() {
  const t = useT().account
  const link = useLinkPage((token) => ask<Names>('GET', `/api/auth/setup?token=${encodeURIComponent(token)}`))
  const [changed, setChanged] = useState<Names>()
  const [password, setPassword] = useState({ next: '', again: '' })
  const { token, busy, passwords, passkeys } = link
  const admin = changed ?? link.loaded
  const oidc = link.config?.oidc

  const withPassword = () => {
    if (password.next !== password.again) return link.setError(t.passwordsDiffer)
    link.send(async () => {
      await signedIn(await ask<Me>('POST', '/api/auth/setup', { token, ...admin, password: password.next }))
      openApp()
    })
  }

  const withPasskey = () => {
    if (!admin?.username.trim() || !admin.displayName.trim()) return link.setOutcome({ error: t.passkeys.namesNeeded })
    link.sendPasskey(async () => {
      await setUpWithPasskey(token, admin)
      openApp()
    })
  }

  if (link.problem)
    return (
      <LinkProblem title={t.setup.title} problem={link.problem} onRetry={link.retry}>
        {link.problem.reason === 'closed' ? (
          <Button type="button" className="h-11" onClick={openApp}>
            {t.openApp}
          </Button>
        ) : (
          <Note>{t.setup.newLink}</Note>
        )}
      </LinkProblem>
    )

  return (
    <SignInFrame title={t.setup.title} description={t.setup.description}>
      {admin && (passwords || passkeys) && (
        <form
          className="flex flex-col gap-3"
          aria-label={t.setup.title}
          onSubmit={(event) => {
            event.preventDefault()
            if (passwords) withPassword()
            else withPasskey()
          }}
        >
          <NameFields value={admin} onChange={setChanged} />
          {passwords && (
            <>
              <NewPasswordFields value={password} onChange={setPassword} />
              <ErrorLine error={link.error} />
              <Button type="submit" className="h-11" disabled={busy}>
                {t.setup.submit}
              </Button>
            </>
          )}
        </form>
      )}
      {admin && passkeys && (
        <OtherWay only={!passwords} hint={t.passkeys.hint} label={t.passkeys.setUp} disabled={busy} onClick={withPasskey}>
          <PasskeyOutcome outcome={link.outcome} />
        </OtherWay>
      )}
      {admin && oidc && (
        <OtherWay
          only={!passwords}
          hint={t.oidc.useLogin(oidc.name)}
          label={t.oidc.setUp(oidc.name)}
          disabled={busy || !oidc.available}
          onClick={() => link.send(() => startOidc('setup', token))}
        >
          {!oidc.available && <p className="text-sm text-muted-foreground">{t.oidc.unavailable(oidc.name)}</p>}
          {!passwords && <ErrorLine error={link.error} />}
        </OtherWay>
      )}
      {admin && <PasskeysElsewhere config={link.config} />}
    </SignInFrame>
  )
}
