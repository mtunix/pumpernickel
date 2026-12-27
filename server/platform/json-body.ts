// Reading the body of a request, for every route that takes JSON: express.json(), and the refusal of a character no
// text of the app can have. A NUL (U+0000) ends the SQL that SQLite reads, and PostgreSQL's text has no such character:
// without this check the write fails in the middle of a statement, as a fault of the server.
import express, { type NextFunction, type Request, type Response } from 'express'
import { messagesFor } from './errors.ts'

/**
 * Whether JSON text has an escaped NUL. A look at the bytes first, which nearly always ends it (no walk over the
 * values); then not a backslash someone wrote before the text u0000, which JSON has as two.
 */
export const hasNul = (json: Buffer) => json.includes('\\u0000') && /(?<!\\)(?:\\\\)*\\u0000/.test(json.toString())

/** Middleware, one after the other: the body read into req.body, then 400 if it, or the address, has a NUL. */
export function jsonBody() {
  const read = express.json({
    verify: (_req, res, body) => {
      ;(res as Response).locals.nulInBody = hasNul(body)
    },
  })
  const refuseNul = (req: Request, res: Response, next: NextFunction) => {
    if (!res.locals.nulInBody && !req.url.includes('%00')) return next()
    res.status(400).json({ error: messagesFor(req).errors.nul })
  }
  return [read, refuseNul]
}
