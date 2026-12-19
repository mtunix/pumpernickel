import { useEffect, useRef, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { addPasskey, ask, authConfig, passkeysHere, signedIn, type AuthConfig, type Me } from '../account.ts'
import { useT } from '../../i18n/index.ts'
import { HttpError, json, send } from '../../offline/http.ts'
import { navigate } from '../../app/router.ts'
import { useBusy } from '../../common/use-busy.ts'
import { ErrorLine, NewPasswordFields, Note, SignInFrame } from './Frame.tsx'
import { PasskeyOutcome, PasskeysElsewhere, usePasskeyOutcome } from './Passkey.tsx'

const openApp = () => navigate({ tab: 'today' }, { replace: true })

/**
 * /login/link?token=…: a sign-in link from the command line (server/cli.ts login-link), for someone without a password
 * or who forgot it. The page sends it once when it opens (a POST: a preview of the address doesn't use it up), which
 * signs them in, then offers to set a password right here (with password sign-in on: for 15 minutes no current one
 * is asked for), or to add a passkey (with passkeys on: the sign-in is new, so nothing else is asked). A link that
 * doesn't work says why and how to get a new one.
 */
export function LinkPage() {
  const t = useT().account
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [me, setMe] = useState<Me>()
  const [problem, setProblem] = useState<{ error: string; offline: boolean }>()
  const [password, setPassword] = useState({ next: '', again: '' })
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, run] = useBusy()
  const [config, setConfig] = useState<AuthConfig>()
  const [outcome, attempt] = usePasskeyOutcome()
  const [added, setAdded] = useState(false)
  const sent = useRef(false)

  async function use() {
    if (sent.current) return
    sent.current = true
    try {
      setProblem(undefined)
      const person = await ask<Me>('POST', '/api/auth/link', { token })
      await signedIn(person)
      setMe(person)
      setConfig(await authConfig())
    } catch (e) {
      const offline = !(e instanceof HttpError)
      if (offline) sent.current = false // not sent: may be tried again
      setProblem({ error: (e as Error).message, offline })
    }
  }

  useEffect(() => {
    void use()
  }, [])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!me) return
    if (password.next !== password.again) return setError(t.passwordsDiffer)
    void run(async () => {
      try {
        setError('')
        await json(await send('POST', '/api/auth/password', { next: password.next }, undefined, me.id))
        setDone(true)
      } catch (e) {
        setError((e as Error).message)
      }
    })
  }

  const passkey = () =>
    void run(() =>
      attempt(async () => {
        await addPasskey()
        setAdded(true)
      }),
    )

  if (problem)
    return (
      <SignInFrame title={t.link.title}>
        <ErrorLine error={problem.error} />
        {problem.offline ? (
          <Button type="button" variant="outline" className="h-11" onClick={() => void use()}>
            {t.signIn.retry}
          </Button>
        ) : (
          <Note>{t.link.newLink}</Note>
        )}
      </SignInFrame>
    )

  if (!me)
    return (
      <SignInFrame title={t.link.title} description={t.link.signingIn}>
        {null}
      </SignInFrame>
    )

  return (
    <SignInFrame title={t.link.title}>
      <p role="status" className="flex items-center gap-1.5 text-sm text-success">
        <CircleCheck className="size-4" aria-hidden /> {t.link.signedIn(me.displayName, me.username)}
      </p>
      {done ? (
        <p role="status" className="flex items-center gap-1.5 text-sm text-success">
          <CircleCheck className="size-4" aria-hidden /> {t.link.passwordSet}
        </p>
      ) : (
        me.methods.includes('password') && (
          <form className="flex flex-col gap-3" aria-label={t.link.setPassword} onSubmit={submit}>
            <h2 className="font-heading text-base font-semibold">{t.link.setPassword}</h2>
            <p className="text-sm text-muted-foreground">{t.link.setPasswordHint}</p>
            <NewPasswordFields value={password} onChange={setPassword} />
            <ErrorLine error={error} />
            <Button type="submit" className="h-11" disabled={busy}>
              {t.link.setPassword}
            </Button>
          </form>
        )
      )}
      {passkeysHere(config) === 'here' &&
        (added ? (
          <p role="status" className="flex items-center gap-1.5 text-sm text-success">
            <CircleCheck className="size-4" aria-hidden /> {t.passkeys.added}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t.passkeys.hint}</p>
            <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={passkey}>
              {t.passkeys.add}
            </Button>
            <PasskeyOutcome outcome={outcome} />
          </div>
        ))}
      <PasskeysElsewhere config={config} />
      <Button type="button" variant={done || added ? 'default' : 'outline'} className="h-11" onClick={openApp}>
        {done || added ? t.openApp : t.link.notNow}
      </Button>
    </SignInFrame>
  )
}
