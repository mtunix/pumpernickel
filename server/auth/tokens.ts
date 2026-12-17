// Secret tokens (the device cookie, setup and sign-in links): 32 random bytes, base64url, given out once. Only their
// SHA-256 is stored, so the database alone (a backup, an export of the table) signs nobody in.
import { createHash, randomBytes } from 'node:crypto'

/** A token's SHA-256, hex: what the tables keep and look up. */
export const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex')

/** A new token, and its hash. */
export function newToken() {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: hashToken(token) }
}

/** Whether text can be one of newToken's (43 characters of base64url): anything else is not looked up. */
export const isToken = (text: unknown): text is string => typeof text === 'string' && /^[\w-]{43}$/.test(text)
