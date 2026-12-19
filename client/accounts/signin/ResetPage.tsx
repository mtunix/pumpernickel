import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ask, authConfig, passkeysHere, resetWithPasskey, signedIn, type AuthConfig, type Me } from '../account.ts'
import { useT } from '../../i18n/index.ts'
import { HttpError } from '../../offline/http.ts'
import { navigate } from '../../app/router.ts'
import { useBusy } from '../../common/use-busy.ts'
import { ErrorLine, NewPasswordFields, Note, SignInFrame } from './Frame.tsx'
import { PasskeyOutcome, PasskeysElsewhere, usePasskeyOutcome } from './Passkey.tsx'

const openApp = () => navigate({ tab: 'today' }, { replace: true })

/**
 * /reset?token=…: an admin's reset link for a person (More → Users; server/auth/people.ts). Asks whose it is (GET
 * /api/auth/reset); a new password (twice) is theirs, signs them in on this device and out on every other one. A
 * password the server refuses leaves the link usable; a link that doesn't work says why. With passkeys, "Use a passkey
 * instead" makes a new passkey (the person's others stay); with PASSWORD_LOGIN=false that is the only way.
 */
export function ResetPage() {
  const t = useT().account
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [person, setPerson] = useState<{ username: string; displayName: string }>()
  const [problem, setProblem] = useState<{ error: string; reason?: string }>()
  const [password, setPassword] = useState({ next: '', again: '' })
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const [config, setConfig] = useState<AuthConfig>()
  const [outcome, attempt] = usePasskeyOutcome()

  async function load() {
    try {
      setProblem(undefined)
      setPerson(await ask<{ username: string; displayName: string }>('GET', `/api/auth/reset?token=${encodeURIComponent(token)}`))
      setConfig(await authConfig())
    } catch (e) {
      setProblem({ error: (e as Error).message, reason: e instanceof HttpError ? e.reason : 'offline' })
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (password.next !== password.again) return setError(t.passwordsDiffer)
    void run(async () => {
      try {
        setError('')
        await signedIn(await ask<Me>('POST', '/api/auth/reset', { token, password: password.next }))
        openApp()
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) setProblem({ error: e.message, reason: e.reason })
        else setError((e as Error).message)
      }
    })
  }

  const passkey = () =>
    void run(() =>
      attempt(
        async () => {
          setError('')
          await resetWithPasskey(token)
          openApp()
        },
        (e) => {
          if (!(e instanceof HttpError && e.status === 404)) return false
          setProblem({ error: e.message, reason: e.reason })
          return true
        },
      ),
    )

  const passwords = config?.methods.includes('password') ?? true
  const passkeys = passkeysHere(config) === 'here'

  if (problem)
    return (
      <SignInFrame title={t.reset.title}>
        <ErrorLine error={problem.error} />
        {problem.reason === 'offline' ? (
          <Button type="button" variant="outline" className="h-11" onClick={() => void load()}>
            {t.signIn.retry}
          </Button>
        ) : (
          <Note>{t.reset.newLink}</Note>
        )}
      </SignInFrame>
    )

  return (
    <SignInFrame title={t.reset.title} description={person && t.reset.description(person.displayName, person.username)}>
      {person && passwords && (
        <form className="flex flex-col gap-3" aria-label={t.reset.title} onSubmit={submit}>
          {/* (the username for password managers, which save it with the new password) */}
          <input type="text" name="username" autoComplete="username" value={person.username} readOnly hidden />
          <NewPasswordFields value={password} onChange={setPassword} />
          <ErrorLine error={error} />
          <Button type="submit" className="h-11" disabled={busy}>
            {t.reset.submit}
          </Button>
        </form>
      )}
      {person && passkeys && (
        <div className="flex flex-col gap-3">
          {passwords && <p className="text-center text-sm text-muted-foreground">{t.oidc.or}</p>}
          <p className="text-sm text-muted-foreground">{t.passkeys.hint}</p>
          <Button type="button" variant={passwords ? 'outline' : 'default'} className="h-11" disabled={busy} onClick={passkey}>
            {t.passkeys.reset}
          </Button>
          <PasskeyOutcome outcome={outcome} />
        </div>
      )}
      {person && <PasskeysElsewhere config={config} />}
    </SignInFrame>
  )
}
