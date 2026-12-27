// More → Account's linked logins of the OIDC provider (AccountPage.tsx).
import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { authConfig, startOidc, type AuthConfig } from './account.ts'
import { ProofFields, useProof } from './proof.tsx'
import { api } from '../common/api.ts'
import { formatMoment } from '../common/dates.ts'
import { usePageData } from '../common/page-data.ts'
import { useT } from '../i18n/index.ts'
import { useOidcMessage, useOidcResult } from './signin/oidc-result.ts'
import { useBusy } from '../common/use-busy.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'
import { useProviderBack } from './provider-back.ts'

/** A linked login of the OIDC provider, as GET /api/auth/identities answers (server/auth/oidc.ts). */
type Identity = { id: string; provider: string; email: string | null; createdAt: string; removable: boolean }

/**
 * The OIDC provider's logins linked to the person: linking one (the provider's page, then back here with what came of
 * it: ?oidc=…), unlinking one unless it is their last way in (the server says which).
 */
export function IdentitiesCard() {
  const all = useT().account
  const t = all.identities
  const [config, setConfig] = useState<AuthConfig>()
  useProviderBack(config, setConfig)
  const proof = useProof()
  const { data: identities, error, readError, clearError, save } = usePageData<Identity[]>('/api/auth/identities')
  const [linkError, setLinkError] = useState('')
  const result = useOidcResult()
  const resultMessage = useOidcMessage(result)
  const [busy, run] = useBusy()

  useEffect(() => {
    void authConfig().then(setConfig)
  }, [])

  /** As linking or unlinking starts: why the last one failed goes, whichever it was. */
  function start() {
    setLinkError('')
    clearError()
  }

  const name = config?.oidc?.name ?? ''
  // (Signing in again with the provider links nothing: Link works then.)
  const link = () =>
    void run(async () => {
      try {
        start()
        await startOidc('link', undefined, proof.password)
        proof.done()
      } catch (e) {
        if (!proof.handled(e)) setLinkError((e as Error).message)
      }
    })

  const unlink = (identity: Identity) => {
    start()
    void save(api.delete(`/api/auth/identities/${identity.id}`))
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
                    <Button variant="outline" size="sm" aria-label={t.unlinkNamed(what)} onClick={() => unlink(identity)}>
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
            <ProofFields proof={proof} config={config} text={all.passkeys.card.reauth} onError={setLinkError} />
            <Button type="button" variant="outline" className="self-start" disabled={busy || !config.oidc.available} onClick={link}>
              {t.link(name)}
            </Button>
          </>
        )}
        {config?.oidc && !config.oidc.available && <p className="text-sm text-muted-foreground">{all.oidc.unavailable(name)}</p>}
        <ErrorLine error={linkError || error || readError} />
      </CardContent>
    </Card>
  )
}
