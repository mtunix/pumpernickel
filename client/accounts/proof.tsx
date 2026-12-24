// That it is the person (docs/reference/accounts.md, "Re-authentication"; server/auth/ways-in.ts): what adds a lasting
// way into an account, or makes a link that lets someone in, needs a sign-in within 15 minutes, their password where it
// is a way in, or else signing in again. The server decides; here its refusal becomes the question to ask, the same for
// all of them: adding a passkey, linking a login, a first password, an admin's invite and reset link.
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { type AuthConfig, useMe } from './account.ts'
import { useT } from '../i18n/index.ts'
import { HttpError } from '../offline/http.ts'
import { Field } from './signin/Frame.tsx'
import { SignInAgain } from './signin/SignInAgain.tsx'

/**
 * What the server asked for, once it refused: nothing at first, so nobody types a password it doesn't need. Send
 * password with the request; handled(error) says whether its refusal was that (then ProofFields asks, and the error
 * isn't shown; a wrong password stays an error); done() once it went through. ownPassword: the form asks the password
 * itself (the current one, to change it), so only signing in again is asked here.
 */
export function useProof({ ownPassword = false } = {}) {
  const me = useMe()
  const [asked, setAsked] = useState<'password' | 'signin'>()
  const [typed, setPassword] = useState('')
  const password = (asked === 'password' && typed) || undefined
  return {
    asked,
    typed,
    setPassword,
    password,
    handled(error: unknown) {
      if (!(error instanceof HttpError) || error.status !== 403) return false
      if (error.reason === 'reauth') return (setAsked('signin'), true)
      if (me?.hasPassword && !password && !ownPassword) return (setAsked('password'), true) // (none sent: asked)
      return false
    },
    done() {
      setAsked(undefined)
      setPassword('')
    },
  }
}

export type Proof = ReturnType<typeof useProof>

/** What useProof asks: the password, or signing in again (text: and what to do then); nothing while nothing is asked. */
export function ProofFields({
  proof,
  config,
  text,
  onError,
}: {
  proof: Proof
  config: AuthConfig | undefined
  text: string
  onError: (error: string) => void
}) {
  const t = useT().account.proof
  if (proof.asked === 'password')
    return (
      <Field label={t.password} hint={t.passwordHint}>
        <Input
          className="h-11"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={proof.typed}
          onChange={(e) => proof.setPassword(e.target.value)}
        />
      </Field>
    )
  if (proof.asked === 'signin') return <SignInAgain config={config} text={text} onError={onError} onSignedIn={proof.done} />
  return null
}
