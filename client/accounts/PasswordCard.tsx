// More → Account's new password, while password sign-in is on (AccountPage.tsx).
import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { authConfig, type AuthConfig } from './account.ts'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { HttpError } from '../offline/http.ts'
import { Field, NewPasswordFields } from './signin/Frame.tsx'
import { SignInAgain } from './signin/SignInAgain.tsx'
import { useBusy } from '../common/use-busy.ts'
import { ErrorLine } from './DeleteCard.tsx'

/**
 * Current, new, new again (POST /api/auth/password). The current one may stay empty: with no password yet, or within 15
 * minutes of signing in with a link, the server doesn't ask for it (and says so when it does). Every other device of the
 * person is signed out; the line after says how many.
 */
export function PasswordCard() {
  const t = useT().account
  const [config, setConfig] = useState<AuthConfig>()
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState({ next: '', again: '' })
  const [error, setError] = useState('')
  const [reauth, setReauth] = useState(false)
  const [done, setDone] = useState('')
  const [busy, run] = useBusy()

  useEffect(() => {
    void authConfig().then(setConfig)
  }, [])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setDone('')
    if (password.next !== password.again) return setError(t.passwordsDiffer)
    void run(async () => {
      try {
        setError('')
        setReauth(false)
        const { signedOut } = await api.post<{ signedOut: number }>('/api/auth/password', { ...(current && { current }), next: password.next })
        setCurrent('')
        setPassword({ next: '', again: '' })
        setDone(t.password.changed(signedOut))
      } catch (e) {
        // A first password is a new way in: more than 15 minutes after signing in, sign in again first (as for a passkey).
        if (e instanceof HttpError && e.reason === 'reauth') setReauth(true)
        else setError((e as Error).message)
      }
    })
  }

  return (
    <Card role="region" aria-label={t.password.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.password.title}</h2>
        <CardDescription>{t.password.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" aria-label={t.password.title} onSubmit={submit}>
          <Field label={t.password.current} hint={t.password.currentHint}>
            <Input className="h-11" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <NewPasswordFields value={password} onChange={setPassword} />
          {reauth && <SignInAgain config={config} text={t.password.reauth} onError={setError} onSignedIn={() => setReauth(false)} />}
          <ErrorLine error={error} />
          {done && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-success">
              <CircleCheck className="size-4" aria-hidden /> {done}
            </p>
          )}
          <Button type="submit" variant="outline" className="self-start" disabled={busy}>
            {t.password.submit}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
