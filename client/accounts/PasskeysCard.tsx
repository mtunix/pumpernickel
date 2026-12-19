// More → Account's passkeys, when they are on (AccountPage.tsx).
import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { addPasskey, authConfig, passkeysHere, useMe, type AuthConfig, type PasskeyRow } from './account.ts'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { HttpError } from '../offline/http.ts'
import { Field } from './signin/Frame.tsx'
import { PasskeyOutcome, PasskeysElsewhere, usePasskeyOutcome } from './signin/Passkey.tsx'
import { SignInAgain } from './signin/SignInAgain.tsx'
import { useBusy } from '../common/use-busy.ts'
import { ErrorLine } from './DeleteCard.tsx'
import { formatMoment } from './DevicesCard.tsx'

/**
 * The person's passkeys (for this address: GET /api/auth/passkeys): when added and last used, "synced" when a password
 * manager keeps it on their other devices; adding one (named after this browser; the password where it is a way in,
 * unless they signed in within 15 minutes; else "sign in again"), renaming, removing (asked first; never the last way
 * in: the server says which can go). Adding needs this page at the address passkeys work at, and a browser that has them.
 */
export function PasskeysCard() {
  const all = useT().account
  const t = all.passkeys.card
  const me = useMe()
  const [config, setConfig] = useState<AuthConfig>()
  const [rows, setRows] = useState<PasskeyRow[]>()
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const [reauth, setReauth] = useState(false)
  const [added, setAdded] = useState(false)
  const [editing, setEditing] = useState<{ id: string; name: string }>()
  const [removing, setRemoving] = useState<PasskeyRow>()
  const [outcome, attempt] = usePasskeyOutcome()
  const [busy, run] = useBusy()

  const load = () =>
    api
      .get<PasskeyRow[]>('/api/auth/passkeys')
      .then(setRows)
      .catch((e: Error) => setError(e.message))

  useEffect(() => {
    void authConfig().then(setConfig)
    void load()
  }, [])

  const add = () =>
    void run(() =>
      attempt(
        async () => {
          setError('')
          setAdded(false)
          setReauth(false)
          await addPasskey(me?.hasPassword ? password : undefined)
          setPassword('')
          setAdded(true)
          await load()
        },
        (e) => {
          if (!(e instanceof HttpError && e.reason === 'reauth')) return false
          setReauth(true)
          return true
        },
      ),
    )

  const rename = (event: React.FormEvent) => {
    event.preventDefault()
    if (!editing) return
    void run(async () => {
      try {
        setError('')
        await api.put('/api/auth/passkeys/' + editing.id, { name: editing.name })
        setEditing(undefined)
        await load()
      } catch (e) {
        setError((e as Error).message)
      }
    })
  }

  const remove = () =>
    run(async () => {
      if (!removing) return
      try {
        setError('')
        await api.delete('/api/auth/passkeys/' + removing.id)
        await load()
      } catch (e) {
        setError((e as Error).message)
      }
      setRemoving(undefined)
    })

  const here = passkeysHere(config)
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {rows && rows.length === 0 && <p className="text-sm text-muted-foreground">{t.none}</p>}
        {rows && rows.length > 0 && (
          <ul className="flex flex-col divide-y" aria-label={t.title}>
            {rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0">
                {editing?.id === row.id ? (
                  <form className="flex flex-wrap items-end gap-2" aria-label={t.renameNamed(row.name)} onSubmit={rename}>
                    <Field label={t.nameLabel}>
                      <Input
                        className="h-9"
                        maxLength={60}
                        value={editing.name}
                        onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                        required
                        autoFocus
                      />
                    </Field>
                    <Button type="submit" size="sm" disabled={busy}>
                      {t.save}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(undefined)}>
                      {t.cancel}
                    </Button>
                  </form>
                ) : (
                  <div className="flex items-center gap-3">
                    <span className="flex flex-1 flex-col">
                      <span className="flex flex-wrap items-center gap-2 font-medium break-all">
                        {row.name}
                        {row.backedUp && <Badge variant="secondary">{t.synced}</Badge>}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {t.added(formatMoment(row.createdAt))}
                        {row.lastUsedAt && ` · ${t.lastUsed(formatMoment(row.lastUsedAt))}`}
                      </span>
                      {!row.removable && <span className="text-sm text-muted-foreground">{t.last}</span>}
                    </span>
                    <Button variant="outline" size="sm" aria-label={t.renameNamed(row.name)} onClick={() => setEditing({ id: row.id, name: row.name })}>
                      {t.rename}
                    </Button>
                    <Button variant="outline" size="sm" aria-label={t.removeNamed(row.name)} disabled={!row.removable} onClick={() => setRemoving(row)}>
                      {t.remove}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {added && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-success">
            <CircleCheck className="size-4" aria-hidden /> {all.passkeys.added}
          </p>
        )}
        {here === 'here' && (
          <>
            {me?.hasPassword && (
              <Field label={t.password} hint={t.passwordHint}>
                <Input className="h-11" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
            )}
            <Button type="button" variant="outline" className="self-start" disabled={busy} onClick={add}>
              {all.passkeys.add}
            </Button>
            <PasskeyOutcome outcome={outcome} />
          </>
        )}
        {config && !here && config.passkeys && <p className="text-sm text-muted-foreground">{t.unsupported}</p>}
        <PasskeysElsewhere config={config} />
        {reauth && <SignInAgain config={config} onError={setError} onSignedIn={() => setReauth(false)} />}
        <ErrorLine error={error} />
      </CardContent>
      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.removeTitle}</AlertDialogTitle>
            <AlertDialogDescription>{removing && t.removeText(removing.name)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.keep}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault()
                void remove()
              }}
            >
              {t.remove}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
