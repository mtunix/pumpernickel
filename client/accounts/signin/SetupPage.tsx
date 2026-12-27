import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ask, authConfig, passkeysHere, setUpWithPasskey, signedIn, startOidc, type AuthConfig, type Me } from '../account.ts'
import { useT } from '../../i18n/index.ts'
import { HttpError } from '../../offline/http.ts'
import { navigate } from '../../app/router.ts'
import { useBusy } from '../../common/use-busy.ts'
import { ErrorLine, Field, NewPasswordFields, Note, SignInFrame } from './Frame.tsx'
import { PasskeyOutcome, PasskeysElsewhere, usePasskeyOutcome } from './Passkey.tsx'
import { useProviderBack } from '../provider-back.ts'

type Admin = { username: string; displayName: string }

/** Back to the app: the sign-in page, or the app if someone is signed in (app/Root.tsx). */
const openApp = () => navigate({ tab: 'today' }, { replace: true })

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
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [admin, setAdmin] = useState<Admin>()
  const [problem, setProblem] = useState<{ error: string; reason?: string }>()
  const [password, setPassword] = useState({ next: '', again: '' })
  const [error, setError] = useState('')
  const [config, setConfig] = useState<AuthConfig>()
  useProviderBack(config, setConfig)
  const [busy, run] = useBusy()
  const [outcome, attempt, setOutcome] = usePasskeyOutcome()

  async function load() {
    try {
      setProblem(undefined)
      setAdmin(await ask<Admin>('GET', `/api/auth/setup?token=${encodeURIComponent(token)}`))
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
    if (!admin) return
    if (password.next !== password.again) return setError(t.passwordsDiffer)
    void run(async () => {
      try {
        setError('')
        await signedIn(await ask<Me>('POST', '/api/auth/setup', { token, ...admin, password: password.next }))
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
        await startOidc('setup', token)
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) setProblem({ error: e.message, reason: e.reason })
        else setError((e as Error).message)
      }
    })

  const passkey = () => {
    if (!admin) return
    if (!admin.username.trim() || !admin.displayName.trim()) return setOutcome({ error: t.passkeys.namesNeeded })
    void run(() =>
      attempt(
        async () => {
          setError('')
          await setUpWithPasskey(token, admin)
          openApp()
        },
        (e) => {
          if (!(e instanceof HttpError && e.status === 404)) return false
          setProblem({ error: e.message, reason: e.reason })
          return true
        },
      ),
    )
  }

  const passwords = config?.methods.includes('password') ?? true
  const oidc = config?.oidc
  const passkeys = passkeysHere(config) === 'here'

  if (problem)
    return (
      <SignInFrame title={t.setup.title}>
        <ErrorLine error={problem.error} />
        {problem.reason === 'offline' ? (
          <Button type="button" variant="outline" className="h-11" onClick={() => void load()}>
            {t.signIn.retry}
          </Button>
        ) : problem.reason === 'closed' ? (
          <Button type="button" className="h-11" onClick={openApp}>
            {t.openApp}
          </Button>
        ) : (
          <Note>{t.setup.newLink}</Note>
        )}
      </SignInFrame>
    )

  return (
    <SignInFrame title={t.setup.title} description={t.setup.description}>
      {admin && (passwords || passkeys) && (
        <form
          className="flex flex-col gap-3"
          aria-label={t.setup.title}
          onSubmit={(event) => {
            if (passwords) return submit(event)
            event.preventDefault()
            passkey()
          }}
        >
          <Field label={t.signIn.username} hint={t.setup.usernameHint}>
            <Input
              className="h-11"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={admin.username}
              onChange={(e) => setAdmin({ ...admin, username: e.target.value })}
              required
            />
          </Field>
          <Field label={t.setup.displayName} hint={t.setup.displayNameHint}>
            <Input
              className="h-11"
              autoComplete="name"
              value={admin.displayName}
              onChange={(e) => setAdmin({ ...admin, displayName: e.target.value })}
              required
            />
          </Field>
          {passwords && (
            <>
              <NewPasswordFields value={password} onChange={setPassword} />
              <ErrorLine error={error} />
              <Button type="submit" className="h-11" disabled={busy}>
                {t.setup.submit}
              </Button>
            </>
          )}
        </form>
      )}
      {admin && passkeys && (
        <div className="flex flex-col gap-3">
          {passwords && <p className="text-center text-sm text-muted-foreground">{t.oidc.or}</p>}
          <p className="text-sm text-muted-foreground">{t.passkeys.hint}</p>
          <Button type="button" variant={passwords ? 'outline' : 'default'} className="h-11" disabled={busy} onClick={passkey}>
            {t.passkeys.setUp}
          </Button>
          <PasskeyOutcome outcome={outcome} />
        </div>
      )}
      {admin && oidc && (
        <div className="flex flex-col gap-3">
          {passwords && <p className="text-center text-sm text-muted-foreground">{t.oidc.or}</p>}
          <p className="text-sm text-muted-foreground">{t.oidc.useLogin(oidc.name)}</p>
          <Button type="button" variant={passwords ? 'outline' : 'default'} className="h-11" disabled={busy || !oidc.available} onClick={provider}>
            {t.oidc.setUp(oidc.name)}
          </Button>
          {!oidc.available && <p className="text-sm text-muted-foreground">{t.oidc.unavailable(oidc.name)}</p>}
          {!passwords && <ErrorLine error={error} />}
        </div>
      )}
      {admin && <PasskeysElsewhere config={config} />}
    </SignInFrame>
  )
}
