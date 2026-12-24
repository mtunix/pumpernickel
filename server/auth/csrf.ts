// Changes from other sites (cross-site request forgery; docs/reference/accounts.md, "Accounts and sign-in"). The device
// cookie is SameSite=Lax, so a browser doesn't send it with another site's POST. On top of that, for every request but
// GET, HEAD and OPTIONS, with or without a login (AUTH=none is open to the web pages its users visit as well):
// - its Content-Type is application/json, or it has the header X-Pumpernickel: 1. A form of another site can send
//   neither (only text/plain, form-urlencoded and multipart), and fetch() can't without the browser asking the server
//   first (CORS), which this server never allows. The app's own writes are JSON; its one upload (the ONT export, a zip)
//   sends the header.
// - an Origin header, when there is one, is this server's: its host (with port) is the request's (Host, or
//   X-Forwarded-Host behind a proxy TRUST_PROXY believes), and its scheme the request's; or it is PUBLIC_URL. An
//   https Origin is taken where the server itself sees plain http (a proxy in front ends TLS, and TRUST_PROXY isn't
//   set to say so); an http Origin for an https request is not.
// Refusals are 403 in English (only a broken client or another site gets one); the first from each Origin is logged.
import type { NextFunction, Request, Response } from 'express'
import type { AuthSettings } from './settings.ts'

const safe = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Whether origin (an Origin header) is the server req came to, or publicUrl. */
export function sameOrigin(origin: string, req: Request, publicUrl?: string) {
  let url: URL
  try {
    url = new URL(origin)
  } catch {
    return false // "null" (a sandboxed page, a file), or junk
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin.toLowerCase().replace(/\/$/, '')) return false
  if (publicUrl && url.origin === publicUrl) return true
  const host = req.host // (Express: X-Forwarded-Host when TRUST_PROXY believes the proxy, else Host; with its port)
  if (!host) return false
  let server: URL
  try {
    server = new URL(`${url.protocol}//${host}`) // in the Origin's scheme, so a default port reads alike on both
  } catch {
    return false
  }
  const scheme = url.protocol === `${req.protocol}:` || (url.protocol === 'https:' && !req.secure)
  return scheme && url.host === server.host
}

/** The middleware (createApp, after the rate limits, before a body is read). log hears the first refusal per Origin. */
export function csrfGuard(settings: AuthSettings, log: (message: string) => void = console.warn) {
  const logged = new Set<string>()
  return (req: Request, res: Response, next: NextFunction) => {
    if (safe.has(req.method)) return next()
    const type = (req.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
    if (type !== 'application/json' && req.get('X-Pumpernickel') !== '1')
      return void res.status(403).json({ error: 'A change needs Content-Type: application/json or the header X-Pumpernickel: 1.' })
    const origin = req.get('Origin')
    if (origin !== undefined && !sameOrigin(origin, req, settings.publicUrl)) {
      if (logged.size < 100 && !logged.has(origin)) {
        logged.add(origin)
        log(
          `Refused a change sent from ${JSON.stringify(origin.slice(0, 200))} to ${req.protocol}://${req.host}: another site, or this ` +
            'server is opened at an address it does not know: set PUBLIC_URL to it, or TRUST_PROXY for the proxy in front.',
        )
      }
      return void res.status(403).json({ error: 'This change comes from another site (its Origin) and is refused.' })
    }
    next()
  }
}
