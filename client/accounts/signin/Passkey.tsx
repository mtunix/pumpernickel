// The pieces of a passkey's button on the pages outside the app and in More → Account: what its ceremony came to (a
// calm "Cancelled" when the person closed the browser's dialog, else the error), and the note when passkeys work only
// at another address.
import { useState } from 'react'
import { passkeysHere, type AuthConfig } from '../account.ts'
import { useT } from '../../i18n/index.ts'
import { ErrorLine } from '../../common/ErrorLine.tsx'
import { Note } from './Frame.tsx'
import { ceremonyEnd } from './webauthn.ts'

/** What a ceremony came to: nothing yet (or it worked), cancelled, or an error's words. */
export type Outcome = { cancelled?: boolean; error?: string }

/**
 * The outcome of the last ceremony, and attempt(work): runs it, and keeps what came of it. onError may take an error
 * itself (answering true: a link that doesn't work, shown by the page instead).
 */
export function usePasskeyOutcome() {
  const t = useT().account.passkeys
  const [outcome, setOutcome] = useState<Outcome>({})
  async function attempt(work: () => Promise<void>, onError?: (error: unknown) => boolean) {
    setOutcome({})
    try {
      await work()
    } catch (error) {
      const end = ceremonyEnd(error)
      if (end === 'cancelled') return setOutcome({ cancelled: true })
      if (end === 'exists') return setOutcome({ error: t.exists })
      if (onError?.(error)) return
      setOutcome({ error: (error as Error).message })
    }
  }
  return [outcome, attempt, setOutcome] as const
}

/** The line under a passkey's button: "Cancelled." (no error), or the error. */
export function PasskeyOutcome({ outcome }: { outcome: Outcome }) {
  const t = useT().account.passkeys
  if (outcome.cancelled)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t.cancelled}
      </p>
    )
  return <ErrorLine error={outcome.error ?? ''} />
}

/** "Passkeys work at <origin>." when they are on but this page is at another address. */
export function PasskeysElsewhere({ config }: { config: AuthConfig | null | undefined }) {
  const t = useT().account.passkeys
  if (passkeysHere(config) !== 'elsewhere') return null
  return <Note>{t.elsewhere(config!.passkeys!.origin)}</Note>
}
