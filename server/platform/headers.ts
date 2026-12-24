// The headers of every answer (docs/reference/accounts.md, "Security headers"): the API's and the built app's files
// (client.ts, added after createApp) alike, refusals and downloads too. Not a whole Content-Security-Policy: only
// frame-ancestors, which breaks nothing of the app (its inline styles, the barcode reader's wasm) and keeps other pages
// from framing it.
import type { NextFunction, Request, Response } from 'express'

export const securityHeaders = {
  // A file is what its Content-Type says (the service worker is JavaScript, the manifest a manifest), never guessed.
  'X-Content-Type-Options': 'nosniff',
  // Addresses with a link's token (/reset?token=…, /invite?token=…) go to no other site as the Referer.
  'Referrer-Policy': 'same-origin',
  // No other page shows the app in a frame (clicks on it, under something else: "clickjacking").
  'Content-Security-Policy': "frame-ancestors 'none'",
}

/** Middleware (first in createApp): securityHeaders on every answer. */
export function withSecurityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.set(securityHeaders)
  next()
}
