// More → Account's linked logins of the OIDC provider (AccountPage.tsx).
import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { authConfig, startOidc, useMe, type AuthConfig } from './account.ts'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { HttpError } from '../offline/http.ts'
import { Field } from './signin/Frame.tsx'
import { SignInAgain } from './signin/SignInAgain.tsx'
import { useOidcMessage, useOidcResult } from './signin/oidc-result.ts'
import { useBusy } from '../common/use-busy.ts'
import { ErrorLine } from './DeleteCard.tsx'
import { formatMoment } from './DevicesCard.tsx'

/** A linked login of the OIDC provider, as GET /api/auth/identities answers (server/auth/oidc.ts). */
type Identity = { id: string; provider: string; email: string | null; createdAt: string; removable: boolean }

/**
 * The OIDC provider's logins linked to the person: linking one (the provider's page, then back here with what came of
 * it: ?oidc=…), unlinking one unless it is their last way in (the server says which).
 */
export function IdentitiesCard() {
  const all = useT().account
  const t = all.identities
  const me = useMe()
  const [config, setConfig] = useState<AuthConfig>()
  const [password, setPassword] = useState('')
  const [reauth, setReauth] = useState(false)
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
  // Linking needs a sign-in within 15 minutes, or the password where it is a way in (server/auth/ways-in.ts); without
  // one, a 403 reauth offers signing in again (here: with the provider, which links nothing; then Link works).
  const link = () =>
    void run(async () => {
      try {
        setError('')
        setReauth(false)
        await startOidc('link', undefined, me?.hasPassword ? password : undefined)
      } catch (e) {
        if (e instanceof HttpError && e.reason === 'reauth') setReauth(true)
        else setError((e as Error).message)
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
          <>
            {me?.hasPassword && (
              <Field label={all.passkeys.card.password} hint={all.passkeys.card.passwordHint}>
                <Input className="h-11" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
            )}
            <Button type="button" variant="outline" className="self-start" disabled={busy || !config.oidc.available} onClick={link}>
              {t.link(name)}
            </Button>
          </>
        )}
        {reauth && <SignInAgain config={config} onError={setError} onSignedIn={() => setReauth(false)} />}
        {config?.oidc && !config.oidc.available && <p className="text-sm text-muted-foreground">{all.oidc.unavailable(name)}</p>}
        <ErrorLine error={error} />
      </CardContent>
    </Card>
  )
}
