// Whom signing in found for a request (sessions.ts, api-tokens.ts, header.ts put it here, before the routes), for
// whoever asks: the guards, the rate limits, the routes of signing in. With AUTH=none nothing is found.
import type { Request } from 'express'
import type { SignedInWith } from './entities.ts'

/** The signed-in session answering a request. */
export type SignedIn = { sessionId: string; userId: string; method: SignedInWith; createdAt: string; switchedInAt?: string | null }

/**
 * AUTH=header: the person the trusted proxy's header names (auth/header.ts), or why they are refused (their account
 * is disabled, or deleted).
 */
export type HeaderPerson = { userId: string } | { refused: 'disabled' | 'deleted' }

/**
 * An API token's request (auth/api-tokens.ts): the token, its person and what it may do; or refused (wrong, revoked,
 * expired, or its person disabled or deleted).
 */
export type TokenAuth = { tokenId: string; userId: string; scope: 'read' | 'write' } | { refused: 'token' }

/**
 * What a request's cookie stands for: a device of ours (and its token), and the session that answers, if any; with
 * AUTH=header instead, whom the proxy's header names; with an API token (AUTH=accounts) instead of the cookie, the
 * token's person (never the cookie's too).
 */
export type RequestAuth = { deviceId?: string; session?: SignedIn; header?: HeaderPerson; token?: TokenAuth }

const auths = new WeakMap<Request, RequestAuth>()

/**
 * What deviceSessions (or apiTokens, or with AUTH=header headerSignIn) found for req (nothing when none ran: AUTH=none).
 */
export const authOf = (req: Request): RequestAuth => auths.get(req) ?? {}

/** Keeps what was found for req (auth/header.ts). */
export const setAuthOf = (req: Request, auth: RequestAuth) => void auths.set(req, auth)

/**
 * The person req is for, signed in by a session, the proxy's header or an API token; undefined: nobody (AUTH=none: see
 * app.ts).
 */
export function personIdOf(req: Request) {
  const { session, header, token } = authOf(req)
  return session?.userId ?? (header && 'userId' in header ? header.userId : undefined) ?? (token && 'userId' in token ? token.userId : undefined)
}
