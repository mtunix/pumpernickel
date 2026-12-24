// After a 403 reauth (server/auth/ways-in.ts: signed in more than 15 minutes ago, and no password that is a way in):
// signing in again, with a passkey or the OIDC provider (which is asked to ask them anew: server/auth/oidc.ts; back to
// this page), as the person's ways in offer; then what was refused works for 15 minutes (adding a passkey, linking a
// login, a first password, an admin's link).
import { Button } from '@/components/ui/button'
import { passkeysHere, signInWithPasskey, startOidc, type AuthConfig } from '../account.ts'
import { useT } from '../../i18n/index.ts'
import { useBusy } from '../../common/use-busy.ts'
import { PasskeyOutcome, usePasskeyOutcome } from './Passkey.tsx'

/** What proof.tsx asks someone without a password. text: what to do; onSignedIn: signed in again with a passkey (the provider leaves the page). */
export function SignInAgain({
  config,
  text,
  onError,
  onSignedIn,
}: {
  config: AuthConfig | undefined
  text: string
  onError: (error: string) => void
  onSignedIn: () => void
}) {
  const t = useT().account.passkeys.card
  const [outcome, attempt] = usePasskeyOutcome()
  const [busy, run] = useBusy()
  const passkey = () =>
    void run(() =>
      attempt(async () => {
        await signInWithPasskey()
        onSignedIn()
      }),
    )
  const provider = () =>
    void run(async () => {
      try {
        await startOidc('reauth')
      } catch (e) {
        onError((e as Error).message)
      }
    })
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={text}>
      <p className="text-sm">{text}</p>
      <div className="flex flex-wrap gap-2">
        {passkeysHere(config) === 'here' && (
          <Button type="button" variant="outline" disabled={busy} onClick={passkey}>
            {t.signInAgain}
          </Button>
        )}
        {config?.oidc?.available && config.methods.includes('oidc') && (
          <Button type="button" variant="outline" disabled={busy} onClick={provider}>
            {t.signInAgainWith(config.oidc.name)}
          </Button>
        )}
      </div>
      <PasskeyOutcome outcome={outcome} />
    </div>
  )
}
