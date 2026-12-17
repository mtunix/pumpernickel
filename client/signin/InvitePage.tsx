import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ask, authConfig, signedIn, startOidc, type AuthConfig, type Me } from '../account.ts'
import { useT } from '../i18n/index.ts'
import { HttpError } from '../offline/http.ts'
import { navigate } from '../router.ts'
import { useBusy } from '../use-busy.ts'
import { ErrorLine, Field, NewPasswordFields, Note, SignInFrame } from './Frame.tsx'

/** Into the app, which opens the new person's first-run setup (App.tsx). */
const openApp = () => navigate({ tab: 'today' }, { replace: true })

/**
 * /invite?token=…: an admin's invite (More → Users; server/auth/people.ts). Asks whether it works (GET
 * /api/auth/invite: the role it gives); username, display name and a password (twice) make the account, sign the new
 * person in on this device, and open the app: their own first-run setup, without the instance's steps. A field the
 * server refuses (a taken username, a short password) leaves the invite usable; one that doesn't work says why. With
 * the OIDC provider set up, "Sign up with …" makes the account with their provider's login instead (server/auth/oidc.ts:
 * the provider sends the browser back into the app); with PASSWORD_LOGIN=false that is the only way.
 */
export function InvitePage() {
  const t = useT().account
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [role, setRole] = useState<'admin' | 'member'>()
  const [problem, setProblem] = useState<{ error: string; reason?: string }>()
  const [fields, setFields] = useState({ username: '', displayName: '' })
  const [password, setPassword] = useState({ next: '', again: '' })
  const [error, setError] = useState('')
  const [config, setConfig] = useState<AuthConfig>()
  const [busy, run] = useBusy()

  async function load() {
    try {
      setProblem(undefined)
      setRole((await ask<{ role: 'admin' | 'member' }>('GET', `/api/auth/invite?token=${encodeURIComponent(token)}`)).role)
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
        await signedIn(await ask<Me>('POST', '/api/auth/invite', { token, ...fields, password: password.next }))
        openApp()
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) setProblem({ error: e.message, reason: e.reason })
        else setError((e as Error).message)
      }
    })
  }

  const provider = () =>
    void run(async () => {
      try {
        setError('')
        await startOidc('invite', token)
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) setProblem({ error: e.message, reason: e.reason })
        else setError((e as Error).message)
      }
    })

  const passwords = config?.methods.includes('password') ?? true
  const oidc = config?.oidc

  if (problem)
    return (
      <SignInFrame title={t.invite.title}>
        <ErrorLine error={problem.error} />
        {problem.reason === 'offline' ? (
          <Button type="button" variant="outline" className="h-11" onClick={() => void load()}>
            {t.signIn.retry}
          </Button>
        ) : (
          <Note>{t.invite.newLink}</Note>
        )}
      </SignInFrame>
    )

  return (
    <SignInFrame title={t.invite.title} description={role && t.invite.description(role === 'admin')}>
      {role && passwords && (
        <form className="flex flex-col gap-3" aria-label={t.invite.title} onSubmit={submit}>
          <Field label={t.signIn.username} hint={t.setup.usernameHint}>
            <Input
              className="h-11"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={fields.username}
              onChange={(e) => setFields({ ...fields, username: e.target.value })}
              required
            />
          </Field>
          <Field label={t.setup.displayName} hint={t.setup.displayNameHint}>
            <Input className="h-11" autoComplete="name" value={fields.displayName} onChange={(e) => setFields({ ...fields, displayName: e.target.value })} required />
          </Field>
          <NewPasswordFields value={password} onChange={setPassword} />
          <ErrorLine error={error} />
          <Button type="submit" className="h-11" disabled={busy}>
            {t.invite.submit}
          </Button>
        </form>
      )}
      {role && oidc && (
        <div className="flex flex-col gap-3">
          {passwords && <p className="text-center text-sm text-muted-foreground">{t.oidc.or}</p>}
          <p className="text-sm text-muted-foreground">{t.oidc.useLogin(oidc.name)}</p>
          <Button type="button" variant={passwords ? 'outline' : 'default'} className="h-11" disabled={busy || !oidc.available} onClick={provider}>
            {t.oidc.signUp(oidc.name)}
          </Button>
          {!oidc.available && <p className="text-sm text-muted-foreground">{t.oidc.unavailable(oidc.name)}</p>}
          {!passwords && <ErrorLine error={error} />}
        </div>
      )}
    </SignInFrame>
  )
}
