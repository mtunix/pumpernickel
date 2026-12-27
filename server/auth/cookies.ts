// The Cookie header read, and Set-Cookie written: small enough not to need a package (cookie-parser), and only what
// the device cookie (sessions.ts) needs.
import type { Request } from 'express'
import type { AuthSettings } from './settings.ts'

/**
 * The cookies of a Cookie header (`a=1; b=2`): name → value. The first of a name wins (the browser sends the one of
 * the longest path first); a value in double quotes loses them; %-escapes are decoded where they are valid. Pairs
 * without '=' or a name are skipped.
 */
export function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>()
  if (!header) return cookies
  for (const pair of header.split(';')) {
    const equals = pair.indexOf('=')
    if (equals < 0) continue
    const name = pair.slice(0, equals).trim()
    if (!name || cookies.has(name)) continue
    let value = pair.slice(equals + 1).trim()
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1)
    try {
      value = decodeURIComponent(value)
    } catch {
      // not %-escaped: as it is
    }
    cookies.set(name, value)
  }
  return cookies
}

/** Whether a cookie of this app gets Secure for req: COOKIE_SECURE, or with auto whether req came over HTTPS (TRUST_PROXY). */
export const secureFor = (req: Request, settings: Pick<AuthSettings, 'cookieSecure'>) => (settings.cookieSecure === 'auto' ? req.secure : settings.cookieSecure)

export type CookieOptions = {
  /** Seconds; 0 deletes the cookie. */
  maxAge: number
  secure: boolean
  httpOnly?: boolean
  sameSite?: 'Lax' | 'Strict'
  path?: string
}

/** A Set-Cookie value. name and value must be cookie-safe already (the device token is base64url). */
export function setCookie(name: string, value: string, options: CookieOptions) {
  if (!/^[\w-]+$/.test(name) || !/^[\w-]*$/.test(value)) throw new Error('A cookie name or value with characters it cannot have.')
  const parts = [`${name}=${value}`, `Path=${options.path ?? '/'}`, `Max-Age=${Math.max(0, Math.floor(options.maxAge))}`]
  if (options.maxAge <= 0) parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT')
  if (options.httpOnly ?? true) parts.push('HttpOnly')
  parts.push(`SameSite=${options.sameSite ?? 'Lax'}`)
  if (options.secure) parts.push('Secure')
  return parts.join('; ')
}
