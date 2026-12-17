import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, LogOut } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { authConfig, changesNotSent, deleteAccount, meChanged, signOut, startOidc, useMe, type AuthConfig, type Me } from './account.ts'
import { api } from './api.ts'
import { formatMomentDate, formatTime } from './dates.ts'
import { DownloadCard } from './DataPage.tsx'
import { useT } from './i18n/index.ts'
import { Field, NewPasswordFields } from './signin/Frame.tsx'
import { useOidcMessage, useOidcResult } from './signin/oidc-result.ts'
import { useBusy } from './use-busy.ts'
import { deviceOf } from './user-agent.ts'

/** A session of the person, as GET /api/auth/sessions answers (server/auth/routes.ts). */
type Session = { id: string; current: boolean; userAgent: string | null; method: string; signedInAt: string; lastUsedAt: string; endsAt: string }

/** A linked login of the OIDC provider, as GET /api/auth/identities answers (server/auth/oidc.ts). */
type Identity = { id: string; provider: string; email: string | null; createdAt: string; removable: boolean }

/**
 * More → Account (with sign-in: AUTH=accounts or header), every person's: the name shown, a new password (while
 * password sign-in is on), the linked logins of the OIDC provider (when there is one), the devices signed in,
 * downloading one's data, and deleting the account. With AUTH=header the proxy signs people in and out: no password,
 * no devices, a line saying so.
 */
export function AccountPage() {
  const me = useMe()
  const accounts = me?.auth === 'accounts'
  return (
    <div className="flex flex-col gap-4">
      <NameCard />
      {accounts && me.methods.includes('password') && <PasswordCard />}
      {accounts && me.methods.includes('oidc') && <IdentitiesCard />}
      {/* A later version adds "Passkeys" here (add, name, remove; a person can't remove their last way in). */}
      {accounts && <DevicesCard />}
      <DownloadCard />
      <DeleteCard />
    </div>
  )
}

/**
 * The OIDC provider's logins linked to the person: linking one (the provider's page, then back here with what came of
 * it: ?oidc=…), unlinking one unless it is their last way in (the server says which).
 */
function IdentitiesCard() {
  const all = useT().account
  const t = all.identities
  const [config, setConfig] = useState<AuthConfig>()
  const [identities, setIdentities] = useState<Identity[]>()
  const [error, setError] = useState('')
  const result = useOidcResult()
  const resultMessage = useOidcMessage(result)
  const [busy, run] = useBusy()

  const load = () =>
    api
      .get<Identity[]>('/api/auth/identities')
      .then(setIdentities)
      .catch((e: Error) => setError(e.message))

  useEffect(() => {
    void authConfig().then(setConfig)
    void load()
  }, [])

  const name = config?.oidc?.name ?? ''
  const link = () =>
    void run(async () => {
      try {
        setError('')
        await startOidc('link')
      } catch (e) {
        setError((e as Error).message)
      }
    })

  async function unlink(id: string) {
    try {
      setError('')
      await api.delete(`/api/auth/identities/${id}`)
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        {name && <CardDescription>{t.description(name)}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {result === 'linked' ? (
          <p role="status" className="flex items-center gap-1.5 text-sm text-success">
            <CircleCheck className="size-4" aria-hidden /> {resultMessage}
          </p>
        ) : (
          <ErrorLine error={resultMessage} />
        )}
        {identities && identities.length === 0 && name && <p className="text-sm text-muted-foreground">{t.none(name)}</p>}
        {identities && identities.length > 0 && (
          <ul className="flex flex-col divide-y" aria-label={t.title}>
            {identities.map((identity) => {
              const what = identity.email ?? t.login(identity.provider)
              return (
                <li key={identity.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="flex flex-1 flex-col">
                    <span className="font-medium break-all">{what}</span>
                    <span className="text-sm text-muted-foreground">{identity.removable ? t.linked(formatMoment(identity.createdAt)) : t.last}</span>
                  </span>
                  {identity.removable && (
                    <Button variant="outline" size="sm" aria-label={t.unlinkNamed(what)} onClick={() => void unlink(identity.id)}>
                      {t.unlink}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {identities && identities.length === 0 && config?.oidc && (
          <Button type="button" variant="outline" className="self-start" disabled={busy || !config.oidc.available} onClick={link}>
            {t.link(name)}
          </Button>
        )}
        {config?.oidc && !config.oidc.available && <p className="text-sm text-muted-foreground">{all.oidc.unavailable(name)}</p>}
        <ErrorLine error={error} />
      </CardContent>
    </Card>
  )
}

/** The name the app shows (PUT /api/me): shown at once everywhere (account.ts meChanged). */
function NameCard() {
  const t = useT().account.name
  const me = useMe()
  const [name, setName] = useState(me?.displayName ?? '')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, run] = useBusy()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setDone(false)
    void run(async () => {
      try {
        setError('')
        const changed = await api.put<Me>('/api/me', { displayName: name })
        meChanged(changed)
        setName(changed.displayName)
        setDone(true)
      } catch (e) {
        setError((e as Error).message)
      }
    })
  }

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" aria-label={t.title} onSubmit={submit}>
          <Field label={t.label}>
            <Input className="h-11" autoComplete="name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <ErrorLine error={error} />
          {done && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-success">
              <CircleCheck className="size-4" aria-hidden /> {t.saved}
            </p>
          )}
          <Button type="submit" variant="outline" className="self-start" disabled={busy}>
            {t.submit}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

/**
 * Deleting one's own account (account.ts deleteAccount): the password, then asked once more; then signed out here
 * with the data on this device deleted, the sign-in page. The server's refusal (wrong password, the last admin) shows.
 */
function DeleteCard() {
  const t = useT().account.delete
  const me = useMe()
  // The password, if it is a way in here (not with AUTH=header or PASSWORD_LOGIN=false: the server doesn't ask then).
  const asksPassword = me?.auth === 'accounts' && me.methods.includes('password')
  const [password, setPassword] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const confirm = () =>
    run(async () => {
      try {
        setError('')
        await deleteAccount(password)
      } catch (e) {
        setAsking(false)
        setError((e as Error).message)
      }
    })

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-3"
          aria-label={t.title}
          onSubmit={(event) => {
            event.preventDefault()
            setError('')
            setAsking(true)
          }}
        >
          {asksPassword && (
            <Field label={t.password} hint={t.passwordHint}>
              <Input className="h-11" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}
          <ErrorLine error={error} />
          <Button type="submit" variant="destructive" className="self-start" disabled={busy}>
            {t.button}
          </Button>
        </form>
      </CardContent>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.confirmText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.keep}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault() // closed by the sign-in page (or with the error)
                void confirm()
              }}
            >
              {t.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

function ErrorLine({ error }: { error: string }) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )
}

/**
 * Current, new, new again (POST /api/auth/password). The current one may stay empty: with no password yet, or within 15
 * minutes of signing in with a link, the server doesn't ask for it (and says so when it does). Every other device of the
 * person is signed out; the line after says how many.
 */
function PasswordCard() {
  const t = useT().account
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState({ next: '', again: '' })
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, run] = useBusy()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setDone('')
    if (password.next !== password.again) return setError(t.passwordsDiffer)
    void run(async () => {
      try {
        setError('')
        const { signedOut } = await api.post<{ signedOut: number }>('/api/auth/password', { ...(current && { current }), next: password.next })
        setCurrent('')
        setPassword({ next: '', again: '' })
        setDone(t.password.changed(signedOut))
      } catch (e) {
        setError((e as Error).message)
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

/** A moment as "16 Dec 2026, 20:01" (local time). */
function formatMoment(iso: string) {
  const date = new Date(iso)
  return `${formatMomentDate(iso, 'short')}, ${formatTime(`${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`)}`
}

/** The person's sessions on every device (GET /api/auth/sessions), last used first; another one can be signed out. */
function DevicesCard() {
  const t = useT().account.devices
  const [sessions, setSessions] = useState<Session[]>()
  const [error, setError] = useState('')

  const load = () =>
    api
      .get<Session[]>('/api/auth/sessions')
      .then(setSessions)
      .catch((e: Error) => setError(e.message))

  useEffect(() => {
    void load()
  }, [])

  async function end(id: string) {
    try {
      setError('')
      await api.delete(`/api/auth/sessions/${id}`)
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const nameOf = (session: Session) => {
    const { browser, system } = deviceOf(session.userAgent ?? '')
    return t.name(browser, system) || session.userAgent?.slice(0, 60) || t.unknown
  }

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {sessions && (
          <ul className="flex flex-col divide-y" aria-label={t.title}>
            {sessions.map((session) => (
              <li key={session.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="flex flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {nameOf(session)}
                    {session.current && <Badge variant="secondary">{t.thisDevice}</Badge>}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t.lastUsed(formatMoment(session.lastUsedAt))} · {t.signedIn(formatMoment(session.signedInAt))}
                  </span>
                </span>
                {!session.current && (
                  <Button variant="outline" size="sm" aria-label={t.signOutNamed(nameOf(session))} onClick={() => void end(session.id)}>
                    {t.signOut}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <ErrorLine error={error} />
      </CardContent>
    </Card>
  )
}

/**
 * More → Sign out: sends what is waiting first, if it can, then asks; with changes still not sent it says they are lost
 * (signing out deletes the person's data on this device: account.ts). Needs a connection.
 */
export function SignOutButton() {
  const t = useT().account.signOut
  const [waiting, setWaiting] = useState<number>()
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const ask = () =>
    run(async () => {
      setError('')
      setWaiting(await changesNotSent())
    })

  const confirm = () =>
    run(async () => {
      try {
        await signOut()
      } catch (e) {
        setWaiting(undefined)
        setError((e as Error).message)
      }
    })

  return (
    <>
      <button
        type="button"
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left font-medium text-destructive outline-none focus-visible:bg-muted"
        disabled={busy}
        onClick={() => void ask()}
      >
        <LogOut className="size-5" aria-hidden />
        {t.button}
      </button>
      {error && (
        <div className="px-4 pb-3.5">
          <ErrorLine error={error} />
        </div>
      )}
      <AlertDialog open={waiting !== undefined} onOpenChange={(open) => !open && setWaiting(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.title}</AlertDialogTitle>
            <AlertDialogDescription>{waiting ? t.waiting(waiting) : t.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.keep}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault() // closed once signed out (or with the error)
                void confirm()
              }}
            >
              {waiting ? t.confirmAnyway : t.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
