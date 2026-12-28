// What a request gets when it failed and no route answered it, and what the server's log says about it: the last
// middleware of the API (app.ts) and of the built app (client.ts). Without it Express answers an HTML page, with the
// stack and the server's paths unless NODE_ENV is production, and logs the error with all its properties: of a body
// that isn't JSON that is the whole body, a password in it too.
import { DriverException, ValidationError, type MetadataStorage } from '@mikro-orm/core'
import type { NextFunction, Request, Response } from 'express'
import { serverMessages } from '../../shared/i18n/index.ts'
import { acceptedLanguages, languageOf, localeFromLanguages } from '../../shared/locale.ts'
import { refusalText } from './refusals.ts'

/** What Express and its packages (http-errors: status, expose) add to an error. */
type RequestError = Error & { status?: number; expose?: boolean; type?: string; code?: string }

/**
 * The 4xx of an error about the request itself: a body that can't be read (express.json), a % in the path that stands
 * for nothing (the router's URIError), a file that isn't there (sendFile). Undefined for a fault of the server's. Only
 * those: another error's status may be what some other server answered us.
 */
function refusedWith(error: RequestError) {
  const { status } = error
  if (typeof error.expose !== 'boolean' && !(error instanceof URIError)) return undefined
  return status !== undefined && status >= 400 && status < 500 ? status : undefined
}

/**
 * Whether error's message can quote what was sent: JSON.parse's (a piece of the text), the ORM's about a value of the
 * wrong type or a row not found, Postgres's data exceptions ('invalid input syntax for type integer: "…"') and
 * SQLite's 'unrecognized token: "…"' (the ORM writes the values into the SQL).
 */
const quotesValues = (error: Error) =>
  error instanceof SyntaxError ||
  error instanceof ValidationError ||
  (error instanceof DriverException && (error.code?.startsWith('22') || error.message.startsWith('unrecognized token')))

/** error's stack, which begins with its message; only where it happened if the message can quote what was sent. */
function traceOf(error: Error) {
  const stack = error.stack ?? String(error)
  if (!quotesValues(error)) return stack
  const frames = stack.split('\n').filter((line) => /^ +at .*:\d+:\d+\)?$/.test(line))
  return [`${error.name} (its message is left out: it can quote what was sent)`, ...frames].join('\n')
}

/** Whether SQLite could not write its file, in the app without a server: mostly there is no room left on the device. */
const cantWrite = (error: Error) => /SQLITE_(FULL|IOERR|CANTOPEN)|disk I\/O error|disk is full|unable to open database file/.test(error.message)

/**
 * Answers an error, whatever NODE_ENV says. What a constraint of tables refused is the person's input, no fault: a 400
 * that says it in words (refusals.ts). Any other: under /api JSON, elsewhere a line of text, never the error's own
 * words. log hears the method, the path (without the query, where a link's token stands) and, for a fault, the stack;
 * for a refusal only its kind. onDevice: in the app without a server (standalone/app.ts), whose words say nothing of
 * one. Never the body, a header or the error's other properties.
 */
export function answerErrors({
  log = console.error,
  tables,
  onDevice,
}: { log?: (message: string) => void; tables?: MetadataStorage; onDevice?: boolean } = {}) {
  return (error: RequestError, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error) // too late for an answer: Express breaks the connection off
    const constraint = tables && refusalText(error, tables)
    if (constraint !== undefined) return void res.status(400).json({ error: constraint })
    const refused = refusedWith(error)
    log(`${req.method} ${req.path}: ${refused ? `${refused} ${error.type ?? error.code ?? error.name}` : traceOf(error)}`)
    if (!isApi(req)) return void res.sendStatus(refused ?? 500) // (a line of text: the status in words)
    res.status(refused ?? 500)
    const { errors } = messagesFor(req)
    if (refused) return void res.json({ error: refused === 413 ? errors.tooLarge : errors.unreadable })
    const notSaved = req.method !== 'GET' && cantWrite(error)
    res.json({ error: !onDevice ? errors.fault : notSaved ? errors.noRoomOnDevice : errors.faultOnDevice })
  }
}

/** Middleware (the last under /api, client.ts): a route there isn't, in JSON like the API's other answers. */
export const noSuchApiRoute = (req: Request, res: Response) => void res.status(404).json({ error: messagesFor(req).errors.noSuchRoute })

const isApi = (req: Request) => /^\/api(\/|$)/i.test(req.path)

/**
 * The messages in the language the request asks for, which the app sends as it shows it. Not t(): a body is read before
 * the request has its locale (settings/request-locale.ts), and with the database failing it would never get one.
 */
export const messagesFor = (req: Request) => serverMessages[languageOf(localeFromLanguages(acceptedLanguages(req.get('Accept-Language'))))]
