// More → Account's new password, while password sign-in is on (AccountPage.tsx).
import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { authConfig, type AuthConfig, meChanged, useMe } from './account.ts'
import { ProofFields, useProof } from './proof.tsx'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { Field, NewPasswordFields } from './signin/Frame.tsx'
import { useBusy } from '../common/use-busy.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'
import { useProviderBack } from './provider-back.ts'

/**
 * Current, new, new again (POST /api/auth/password). The current one may stay empty: with no password yet, or within 15
 * minutes of signing in with a link, the server doesn't ask for it (and says so when it does). Every other device of the
 * person is signed out; the line after says how many.
 */
export function PasswordCard() {
  const t = useT().account
  const me = useMe()
  const [config, setConfig] = useState<AuthConfig>()
  useProviderBack(config, setConfig)
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState({ next: '', again: '' })
  const [error, setError] = useState('')
  const proof = useProof({ ownPassword: true }) // a first password is a new way in (the current one: this form's field)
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
        const { signedOut } = await api.post<{ signedOut: number }>('/api/auth/password', { ...(current && { current }), next: password.next })
        proof.done()
        if (me) meChanged({ ...me, hasPassword: true }) // (a first one: the passkeys card asks it from now on)
        setCurrent('')
        setPassword({ next: '', again: '' })
        setDone(t.password.changed(signedOut))
      } catch (e) {
        if (!proof.handled(e)) setError((e as Error).message)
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
          <ProofFields proof={proof} config={config} text={t.password.reauth} onError={setError} />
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
