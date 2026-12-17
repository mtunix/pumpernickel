// The browser's passkeys (WebAuthn), through @simplewebauthn/browser: whether it has them, and its dialog to make one
// (navigator.credentials.create) or use one (.get) for the options the server gave (server/auth/passkeys.ts). A seam
// the tests replace (with server/auth/fake-authenticator.ts), as away.to in account.ts.
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/browser'

export const passkeys = {
  /** Whether this browser can make and use passkeys at all. */
  supported: (): boolean => browserSupportsWebAuthn(),
  /** The browser's dialog that makes a passkey: the authenticator's answer. Throws when cancelled or refused. */
  create: (optionsJSON: PublicKeyCredentialCreationOptionsJSON): Promise<RegistrationResponseJSON> => startRegistration({ optionsJSON }),
  /** The browser's dialog that signs in with a passkey (one the authenticator has for this site). */
  get: (optionsJSON: PublicKeyCredentialRequestOptionsJSON): Promise<AuthenticationResponseJSON> => startAuthentication({ optionsJSON }),
}

/**
 * How a ceremony ended without an answer, when it wasn't an error to show: 'cancelled' (the person closed the dialog,
 * or it timed out: NotAllowedError, AbortError), 'exists' (making one where the authenticator has one for the person
 * already: InvalidStateError). Undefined for anything else.
 */
export function ceremonyEnd(error: unknown): 'cancelled' | 'exists' | undefined {
  const name = error instanceof Error ? error.name : undefined
  if (name === 'NotAllowedError' || name === 'AbortError') return 'cancelled'
  if (name === 'InvalidStateError') return 'exists'
  return undefined
}
