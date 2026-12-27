import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ask, signedIn, signUpWithPasskey, startOidc, type Me } from '../account.ts'
import { ErrorLine } from '../../common/ErrorLine.tsx'
import { useT } from '../../i18n/index.ts'
import { NameFields, NewPasswordFields, Note, SignInFrame } from './Frame.tsx'
import { LinkProblem, openApp, OtherWay, useLinkPage } from './link-page.tsx'
import { PasskeyOutcome, PasskeysElsewhere } from './Passkey.tsx'

/**
 * /invite?token=…: an admin's invite (More → Users; server/auth/people.ts). Asks whether it works (GET
 * /api/auth/invite: the role it gives); username, display name and a password (twice) make the account, sign the new
 * person in on this device, and open the app: their own first-run setup, without the instance's steps. A field the
 * server refuses (a taken username, a short password) leaves the invite usable; one that doesn't work says why. With
 * the OIDC provider set up, "Sign up with …" makes the account with their provider's login instead (server/auth/oidc.ts:
 * the provider sends the browser back into the app); with PASSWORD_LOGIN=false that is the only way. With passkeys,
 * "Sign up with a passkey" makes it with the username and display name and a new passkey instead of a password.
 */
export function InvitePage() {
  const t = useT().account
  const link = useLinkPage((token) => ask<{ role: 'admin' | 'member' }>('GET', `/api/auth/invite?token=${encodeURIComponent(token)}`))
  const [names, setNames] = useState({ username: '', displayName: '' })
  const [password, setPassword] = useState({ next: '', again: '' })
  const { token, busy, passwords, passkeys } = link
  const role = link.loaded?.role
  const oidc = link.config?.oidc

  const withPassword = () => {
    if (password.next !== password.again) return link.setError(t.passwordsDiffer)
    link.send(async () => {
      await signedIn(await ask<Me>('POST', '/api/auth/invite', { token, ...names, password: password.next }))
      openApp()
    })
  }

  const withPasskey = () => {
    if (!names.username.trim() || !names.displayName.trim()) return link.setOutcome({ error: t.passkeys.namesNeeded })
    link.sendPasskey(async () => {
      await signUpWithPasskey(token, names)
      openApp()
    })
  }

  if (link.problem)
    return (
      <LinkProblem title={t.invite.title} problem={link.problem} onRetry={link.retry}>
        <Note>{t.invite.newLink}</Note>
      </LinkProblem>
    )

  return (
    <SignInFrame title={t.invite.title} description={role && t.invite.description(role === 'admin')}>
      {role && (passwords || passkeys) && (
        <form
          className="flex flex-col gap-3"
          aria-label={t.invite.title}
          onSubmit={(event) => {
            event.preventDefault()
            if (passwords) withPassword()
            else withPasskey()
          }}
        >
          <NameFields value={names} onChange={setNames} />
          {passwords && (
            <>
              <NewPasswordFields value={password} onChange={setPassword} />
              <ErrorLine error={link.error} />
              <Button type="submit" className="h-11" disabled={busy}>
                {t.invite.submit}
              </Button>
            </>
          )}
        </form>
      )}
      {role && passkeys && (
        <OtherWay only={!passwords} hint={t.passkeys.hint} label={t.passkeys.signUp} disabled={busy} onClick={withPasskey}>
          <PasskeyOutcome outcome={link.outcome} />
        </OtherWay>
      )}
      {role && oidc && (
        <OtherWay
          only={!passwords}
          hint={t.oidc.useLogin(oidc.name)}
          label={t.oidc.signUp(oidc.name)}
          disabled={busy || !oidc.available}
          onClick={() => link.send(() => startOidc('invite', token))}
        >
          {!oidc.available && <p className="text-sm text-muted-foreground">{t.oidc.unavailable(oidc.name)}</p>}
          {!passwords && <ErrorLine error={link.error} />}
        </OtherWay>
      )}
      {role && <PasskeysElsewhere config={link.config} />}
    </SignInFrame>
  )
}
