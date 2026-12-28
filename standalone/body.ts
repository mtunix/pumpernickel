// Reading the body of a request, as server/platform/json-body.ts does with Express's express.json(): the text into
// req.body ({} for a POST or PUT without one, as Express makes of it), 400 for one that isn't JSON (an object or a list) and for a NUL character. (No limit of its size: that
// protects a server.)
import type { NextFunction, Request, Response } from 'express'
import { messagesFor } from '../server/platform/errors.ts'

const escapedNul = /(?<!\\)(?:\\\\)*\\u0000/

export function jsonBody(req: Request, res: Response, next: NextFunction) {
  const text = (req.body as string | undefined) ?? (req.method === 'POST' || req.method === 'PUT' ? '' : undefined)
  if ((text !== undefined && escapedNul.test(text)) || req.url.includes('%00')) return void res.status(400).json({ error: messagesFor(req).errors.nul })
  if (text !== undefined) {
    try {
      if (text && !/^\s*[[{]/.test(text)) throw new SyntaxError('The body is neither an object nor a list.')
      req.body = text ? JSON.parse(text) : {}
    } catch (error) {
      return next(Object.assign(error as Error, { status: 400, expose: true, type: 'entity.parse.failed' }))
    }
  }
  next()
}
