// What the pages a link with ?token= opens share: the admin's setup link (SetupPage), an invite (InvitePage) and a
// reset link (ResetPage).
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { authConfig, passkeysHere, type AuthConfig } from '../account.ts'
import { useProviderBack } from '../provider-back.ts'
import { navigate } from '../../app/router.ts'
import { ErrorLine } from '../../common/ErrorLine.tsx'
import { useBusy } from '../../common/use-busy.ts'
import { useT } from '../../i18n/index.ts'
import { HttpError } from '../../offline/http.ts'
import { SignInFrame } from './Frame.tsx'
import { usePasskeyOutcome } from './Passkey.tsx'

/** Into the app: a person signed in here now, else the sign-in page (app/Root.tsx). */
export const openApp = () => navigate({ tab: 'today' }, { replace: true })

/** Why the link can't be used: the server's words and its reason, or 'offline' when it couldn't be asked. */
type Problem = { error: string; reason?: string }

/**
 * The state of such a page. read: asks what the link is for (loaded), once the page opens and again with retry; it
 * doesn't use the link up. send and sendPasskey do one thing at a time with it, such as claiming an account. What is
 * refused then is said under the form (error) or the passkey's button (outcome), and the link stays usable; a link that
 * doesn't work any more (404) becomes the page's problem (LinkProblem).
 */
export function useLinkPage<T>(read: (token: string) => Promise<T>) {
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [loaded, setLoaded] = useState<T>()
  const [config, setConfig] = useState<AuthConfig>()
  useProviderBack(config, setConfig)
  const [problem, setProblem] = useState<Problem>()
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const [outcome, attempt, setOutcome] = usePasskeyOutcome()

  async function retry() {
    try {
      setProblem(undefined)
      setLoaded(await read(token))
      setConfig(await authConfig())
    } catch (e) {
      setProblem({ error: (e as Error).message, reason: e instanceof HttpError ? e.reason : 'offline' })
    }
  }

  useEffect(() => {
    void retry()
  }, [])

  /** Whether an error says that the link doesn't work: shown by the page then. */
  function isLinkProblem(e: unknown) {
    if (!(e instanceof HttpError && e.status === 404)) return false
    setProblem({ error: e.message, reason: e.reason })
    return true
  }

  const send = (work: () => Promise<void>) =>
    void run(async () => {
      try {
        setError('')
        await work()
      } catch (e) {
        if (!isLinkProblem(e)) setError((e as Error).message)
      }
    })

  const sendPasskey = (work: () => Promise<void>) =>
    void run(() =>
      attempt(async () => {
        setError('')
        await work()
      }, isLinkProblem),
    )

  return {
    token,
    loaded,
    problem,
    retry,
    error,
    setError,
    busy,
    send,
    sendPasskey,
    outcome,
    setOutcome,
    /** The ways in the server offers here (config undefined: not known yet, a password). */
    config,
    passwords: config?.methods.includes('password') ?? true,
    passkeys: passkeysHere(config) === 'here',
  }
}

/** The page of a link that can't be used: why, and Try again without a connection, else what to do (children). */
export function LinkProblem(props: { title: string; problem: Problem; onRetry: () => Promise<void>; children: React.ReactNode }) {
  const t = useT().account
  return (
    <SignInFrame title={props.title}>
      <ErrorLine error={props.problem.error} />
      {props.problem.reason === 'offline' ? (
        <Button type="button" variant="outline" className="h-11" onClick={() => void props.onRetry()}>
          {t.signIn.retry}
        </Button>
      ) : (
        props.children
      )}
    </SignInFrame>
  )
}

/** Another way than the password, under it ("or", unless it is the only one): a line about it, its button, and what came of it. */
export function OtherWay(props: { only: boolean; hint: string; label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  const t = useT().account
  return (
    <div className="flex flex-col gap-3">
      {!props.only && <p className="text-center text-sm text-muted-foreground">{t.oidc.or}</p>}
      <p className="text-sm text-muted-foreground">{props.hint}</p>
      <Button type="button" variant={props.only ? 'default' : 'outline'} className="h-11" disabled={props.disabled} onClick={props.onClick}>
        {props.label}
      </Button>
      {props.children}
    </div>
  )
}
