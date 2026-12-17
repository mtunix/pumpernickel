import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { type AuthConfig, authConfig, checkMe, type Me, signIn } from '../account.ts'
import { useT } from '../i18n/index.ts'
import { useBusy } from '../use-busy.ts'
import { ErrorLine, Field, Note, SignInFrame } from './Frame.tsx'

/**
 * Shown at any address while nobody is signed in on this device (Root.tsx); after signing in, the page of that address
 * opens. The ways in are the server's (GET /api/auth/config): a password today; a later version adds its buttons below
 * the form. No "forgot password": a new one is set with a link from the admin. Without a connection it says so (and
 * tries again when the connection is back). previous: who was signed in until their session ended (the name is filled
 * in; their waiting changes stay on the device and are sent once they are signed in again).
 */
export function SignInPage({ previous }: { previous?: Me }) {
  const t = useT().account
  const [config, setConfig] = useState<AuthConfig | null>() // null: no connection; undefined: asking
  const [username, setUsername] = useState(previous?.username ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  async function load() {
    const answer = await authConfig()
    setConfig(answer ?? null)
    // The connection is back (or AUTH=none, or signed in in another tab): perhaps someone is signed in after all.
    if (answer) void checkMe()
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

  const passwords = config?.methods.includes('password') ?? true // offline: the form, which says so when sent
  return (
    <SignInFrame title={t.signIn.title}>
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
        <Note>{t.signIn.passwordOff}</Note>
      )}
      {/* The other ways in of later versions (passkeys, OIDC) go here, from config.methods. */}
    </SignInFrame>
  )
}
