import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { type AuthConfig, authConfig, checkMe, type Me, passkeysHere, signIn, signInWithPasskey, startOidc } from '../account.ts'
import { useT } from '../../i18n/index.ts'
import { useBusy } from '../../common/use-busy.ts'
import { ErrorLine } from '../../common/ErrorLine.tsx'
import { Field, Note, SignInFrame } from './Frame.tsx'
import { useOidcMessage, useOidcResult } from './oidc-result.ts'
import { PasskeyOutcome, PasskeysElsewhere, usePasskeyOutcome } from './Passkey.tsx'
import { useProviderBack } from '../provider-back.ts'

/**
 * Shown at any address while nobody is signed in on this device (app/Root.tsx); after signing in, the page of that
 * address opens. The ways in are the server's (GET /api/auth/config): the password form, a passkey (where this page is
 * at the address passkeys work at, and the browser has them; at another, a note says where), and the OIDC provider's
 * button (off, with a note, while the provider can't be reached); what its callback said, if it sent the browser here.
 * No "forgot password": a new one is set with a link from the admin. Without a connection it says so (and tries again
 * when the connection is back). previous: who was signed in until their session ended (the name is filled in; their
 * waiting changes stay on the device and are sent once they are signed in again). With AUTH=header there is nothing to
 * sign in with here: the proxy in front does it, and the page says so (refused: the server's words for a disabled
 * account). The account switcher's "Add person" shows it too (adding): whoever signs in here is signed in next to the
 * person using the app now (server/auth/sessions.ts signIn keeps the device's other sessions), with a way back to them.
 */
export function SignInPage({
  previous,
  refused,
  adding,
  back,
}: {
  previous?: Me
  refused?: string
  /**
   * The switcher's "Add person": the name of the person signed in now, who stays signed in (accounts/account.ts
   * startAdding).
   */
  adding?: string
  /** A way back (to the person signed in now while adding; to the chooser of the device's people). */
  back?: { label: string; onClick: () => void }
}) {
  const t = useT().account
  const [config, setConfig] = useState<AuthConfig | null>() // null: no connection; undefined: asking
  useProviderBack(config, setConfig)
  const [username, setUsername] = useState(previous?.username ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const oidcMessage = useOidcMessage(useOidcResult())
  const [outcome, attempt] = usePasskeyOutcome()

  async function load() {
    const answer = await authConfig()
    setConfig(answer ?? null)
    // The connection is back (or AUTH=none, or signed in in another tab): perhaps someone is signed in after all.
    // (Not while adding a person: someone is, and stays until the new one signs in.)
    if (answer && !adding) void checkMe()
  }

  useEffect(() => {
    void load()
    const online = () => void load()
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    void run(async () => {
      try {
        setError('')
        await signIn(username, password)
      } catch (e) {
        setError((e as Error).message)
        setPassword('')
      }
    })
  }

  const provider = () =>
    void run(async () => {
      try {
        setError('')
        await startOidc('signin')
      } catch (e) {
        setError((e as Error).message)
      }
    })

  const passkey = () => void run(() => attempt(signInWithPasskey))

  if (config?.auth === 'header')
    return (
      <SignInFrame title={t.header.title}>
        {refused ? <ErrorLine error={refused} /> : <Note>{t.header.text}</Note>}
        <Button type="button" variant="outline" className="h-11" onClick={() => void load()}>
          {t.signIn.retry}
        </Button>
      </SignInFrame>
    )

  const passwords = config?.methods.includes('password') ?? true // offline: the form, which says so when sent
  const oidc = config?.oidc
  const passkeys = passkeysHere(config) === 'here'
  return (
    <SignInFrame title={adding ? t.switcher.adding : t.signIn.title}>
      <ErrorLine error={oidcMessage} />
      {adding && <Note>{t.switcher.addingNote(adding)}</Note>}
      {previous && <Note>{t.signIn.ended(previous.displayName)}</Note>}
      {config?.setupPending && <Note>{t.signIn.setupPending}</Note>}
      {config === null && (
        <div className="flex flex-col gap-2">
          <ErrorLine error={t.offline} />
          <Button type="button" variant="outline" className="h-11" onClick={() => void load()}>
            {t.signIn.retry}
          </Button>
        </div>
      )}
      {passwords ? (
        <form className="flex flex-col gap-3" aria-label={t.signIn.title} onSubmit={submit}>
          <Field label={t.signIn.username}>
            <Input
              className="h-11"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </Field>
          <Field label={t.signIn.password}>
            <Input
              className="h-11"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          <ErrorLine error={error} />
          <Button type="submit" className="h-11" disabled={busy}>
            {t.signIn.submit}
          </Button>
          <p className="text-sm text-muted-foreground">{t.signIn.forgot}</p>
        </form>
      ) : (
        !oidc && !passkeys && <Note>{t.signIn.passwordOff}</Note>
      )}
      {/* The other ways in, from config: a passkey, the OIDC provider. */}
      {(passkeys || oidc) && (
        <div className="flex flex-col gap-3">
          {passwords && <p className="text-center text-sm text-muted-foreground">{t.oidc.or}</p>}
          {passkeys && (
            <>
              <Button type="button" variant={passwords ? 'outline' : 'default'} className="h-11" disabled={busy} onClick={passkey}>
                {t.passkeys.signIn}
              </Button>
              <PasskeyOutcome outcome={outcome} />
            </>
          )}
          {oidc && (
            <>
              <Button
                type="button"
                variant={passwords || passkeys ? 'outline' : 'default'}
                className="h-11"
                disabled={busy || !oidc.available}
                onClick={provider}
              >
                {t.oidc.signIn(oidc.name)}
              </Button>
              {!oidc.available && <p className="text-sm text-muted-foreground">{t.oidc.unavailable(oidc.name)}</p>}
              {!passwords && <ErrorLine error={error} />}
            </>
          )}
        </div>
      )}
      <PasskeysElsewhere config={config} />
      {back && (
        <Button type="button" variant="ghost" className="h-11" onClick={back.onClick}>
          {back.label}
        </Button>
      )}
    </SignInFrame>
  )
}
