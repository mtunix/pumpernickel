// Secret tokens (the device cookie, setup and sign-in links, API tokens): 32 random bytes, base64url, given out once.
// Only their SHA-256 is stored, so the database alone (a backup, an export of the table) signs nobody in.
import { createHash, randomBytes } from 'node:crypto'
import type { IncomingMessage } from 'node:http'

/** A token's SHA-256, hex: what the tables keep and look up. */
export const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex')

/** A new token, and its hash. */
export function newToken() {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: hashToken(token) }
}

/** Whether text can be one of newToken's (43 characters of base64url): anything else is not looked up. */
export const isToken = (text: unknown): text is string => typeof text === 'string' && /^[\w-]{43}$/.test(text)

/**
 * The credentials of req's Authorization header of the Bearer scheme (an API token: api-tokens.ts), the scheme in any
 * case (RFC 7235): undefined when there is none (no header, or another scheme, such as a proxy's Basic: as if absent);
 * '' when they can't be one token (none after the scheme, or several Bearer headers). Every Authorization header
 * counts, in whatever order they came (req.headers keeps only the first).
 */
export function bearerOf(req: IncomingMessage): string | undefined {
  const bearers = (req.headersDistinct.authorization ?? []).flatMap((value) => {
    const match = /^bearer(?:[ \t]+(.*))?$/i.exec(value.trim())
    return match ? [match[1] ?? ''] : []
  })
  if (bearers.length === 0) return undefined
  return bearers.length === 1 ? bearers[0] : ''
}
