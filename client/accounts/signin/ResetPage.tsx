import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ask, resetWithPasskey, signedIn, type Me } from '../account.ts'
import { ErrorLine } from '../../common/ErrorLine.tsx'
import { useT } from '../../i18n/index.ts'
import { NewPasswordFields, Note, SignInFrame, type Names } from './Frame.tsx'
import { LinkProblem, openApp, OtherWay, useLinkPage } from './link-page.tsx'
import { PasskeyOutcome, PasskeysElsewhere } from './Passkey.tsx'

/**
 * /reset?token=…: an admin's reset link for a person (More → Users; server/auth/people.ts). Asks whose it is (GET
 * /api/auth/reset); a new password (twice) is theirs, signs them in on this device and out on every other one. A
 * password the server refuses leaves the link usable; a link that doesn't work says why. With passkeys, "Use a passkey
 * instead" makes a new passkey (the person's others stay); with PASSWORD_LOGIN=false that is the only way.
 */
export function ResetPage() {
  const t = useT().account
  const link = useLinkPage((token) => ask<Names>('GET', `/api/auth/reset?token=${encodeURIComponent(token)}`))
  const [password, setPassword] = useState({ next: '', again: '' })
  const { token, busy, passwords, passkeys, loaded: person } = link

  const withPassword = (event: React.FormEvent) => {
    event.preventDefault()
    if (password.next !== password.again) return link.setError(t.passwordsDiffer)
    link.send(async () => {
      await signedIn(await ask<Me>('POST', '/api/auth/reset', { token, password: password.next }))
      openApp()
    })
  }

  const withPasskey = () =>
    link.sendPasskey(async () => {
      await resetWithPasskey(token)
      openApp()
    })

  if (link.problem)
    return (
      <LinkProblem title={t.reset.title} problem={link.problem} onRetry={link.retry}>
        <Note>{t.reset.newLink}</Note>
      </LinkProblem>
    )

  return (
    <SignInFrame title={t.reset.title} description={person && t.reset.description(person.displayName, person.username)}>
      {person && passwords && (
        <form className="flex flex-col gap-3" aria-label={t.reset.title} onSubmit={withPassword}>
          {/* (the username for password managers, which save it with the new password) */}
          <input type="text" name="username" autoComplete="username" value={person.username} readOnly hidden />
          <NewPasswordFields value={password} onChange={setPassword} />
          <ErrorLine error={link.error} />
          <Button type="submit" className="h-11" disabled={busy}>
            {t.reset.submit}
          </Button>
        </form>
      )}
      {person && passkeys && (
        <OtherWay only={!passwords} hint={t.passkeys.hint} label={t.passkeys.reset} disabled={busy} onClick={withPasskey}>
          <PasskeyOutcome outcome={link.outcome} />
        </OtherWay>
      )}
      {person && <PasskeysElsewhere config={link.config} />}
    </SignInFrame>
  )
}
