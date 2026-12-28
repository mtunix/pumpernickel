// What answers a request in place of Express, for the features' routes (server/features.ts), which were written for it:
// the same paths match (whatever the case, a slash at the end or not, a parameter in place of one part), handlers go
// on with next(), an error or a rejected promise goes to one place, and res does what those routes ask of it. Not all
// of Express: a route that needs more fails when it is registered (a pattern) or tested (standalone/same.test.ts sends
// a request to every one).
import type { Express, Request, Response } from 'express'

/** A request to the API, as the page hands it over. */
export type ApiRequest = { method: string; url: string; headers: Record<string, string>; body?: string }

/** Its answer; a body of null for a status that has none. */
export type ApiAnswer = { status: number; headers: Record<string, string>; body: string | null }

type Next = (error?: unknown) => void
type Handler = (req: Request, res: Response, next: Next) => unknown
type Layer = { method?: string; pattern: RegExp; names: string[]; handler: Handler }

export type RouterOptions = {
  /** Answers what a handler threw or handed to next (Express's error handler). */
  onError: (error: Error, req: Request, res: Response, next: Next) => void
  /** Answers a request no route took. */
  noRoute: Handler
  /** Runs the handlers of a request (go) with what belongs to it around them; if it throws after all, onError answers. */
  around: (req: Request, go: () => Promise<ApiAnswer>) => Promise<ApiAnswer>
}

/** The pattern of an Express path, with its parameters' names; within: of all paths that begin with it (app.use). */
function patternOf(path: string, within: boolean) {
  if (!/^(\/:?[\w.-]+)+$/.test(path)) throw new Error(`The router (standalone/router.ts) has no paths like ${path}: only parts and :parameters.`)
  const names: string[] = []
  const source = path.replace(/[.]/g, '\\.').replace(/:(\w+)/g, (_, name: string) => {
    names.push(name)
    return '([^/]+?)'
  })
  return { names, pattern: new RegExp(within ? `^${source}(?:/|$)` : `^${source}/?$`, 'i') }
}

/** The parameters a layer's pattern found in a path, or none when it doesn't match; a % that stands for nothing is a 400. */
function paramsIn(layer: Layer, path: string) {
  const found = layer.pattern.exec(path)
  if (!found) return undefined
  const params: Record<string, string> = Object.create(null)
  layer.names.forEach((name, i) => {
    try {
      params[name] = decodeURIComponent(found[i + 1])
    } catch {
      throw Object.assign(new URIError(`Failed to decode param '${found[i + 1]}'`), { status: 400 })
    }
  })
  return params
}

/** The query as Express reads it: a name given several times is a list. */
function queryOf(search: string) {
  const query: Record<string, string | string[]> = Object.create(null)
  for (const [name, value] of new URLSearchParams(search)) {
    const before = query[name]
    query[name] = before === undefined ? value : Array.isArray(before) ? [...before, value] : [before, value]
  }
  return query
}

const types: Record<string, string> = { json: 'application/json', csv: 'text/csv', txt: 'text/plain', html: 'text/html' }

/** A Content-Type with its charset, as Express completes it; type: one, or a file's ending. */
function contentType(type: string) {
  const full = type.includes('/') ? type : types[type]
  if (!full) throw new Error(`The router (standalone/router.ts) doesn't know the type ${type}.`)
  return !/charset/i.test(full) && /^(text\/|application\/json)/.test(full) ? `${full}; charset=utf-8` : full
}

/** The answer being made: res. Its methods call each other as Express's do (json → send → end; idempotency.ts replaces some). */
class Answer {
  statusCode = 200
  headersSent = false
  locals: Record<string, unknown> = {}
  readonly sent: Promise<ApiAnswer>
  #headers = new Headers()
  #send!: (answer: ApiAnswer) => void
  #closed: (() => void)[] = []

  constructor() {
    this.sent = new Promise((resolve) => (this.#send = resolve))
  }

  status(status: number) {
    this.statusCode = status
    return this
  }
  set(name: string, value: string) {
    this.#headers.set(name, name.toLowerCase() === 'content-type' ? contentType(value) : value)
    return this
  }
  type(type: string) {
    return this.set('Content-Type', contentType(type))
  }
  attachment(name: string) {
    this.type(name.slice(name.lastIndexOf('.') + 1))
    const quoted = /^[\w.-]+$/.test(name) ? name : `"${name}"`
    return this.set('Content-Disposition', `attachment; filename=${quoted}`)
  }
  json(value: unknown) {
    if (!this.#headers.has('Content-Type')) this.type('json')
    return this.send(JSON.stringify(value))
  }
  send(body?: unknown): unknown {
    if (body !== undefined && body !== null && typeof body !== 'string') return this.json(body)
    if (typeof body === 'string' && !this.#headers.has('Content-Type')) this.type('html')
    return this.end(body ?? '')
  }
  sendStatus(status: number) {
    return this.status(status).type('txt').send(String(status))
  }
  end(body: string = '') {
    if (this.headersSent) throw new Error('The request was answered already.')
    this.headersSent = true
    const bodyless = this.statusCode === 204 || this.statusCode === 304
    if (bodyless) this.#headers.delete('Content-Type')
    this.#send({ status: this.statusCode, headers: Object.fromEntries(this.#headers), body: bodyless ? null : body })
    return this
  }
  on(event: string, listener: () => void) {
    if (event !== 'close') throw new Error(`The router (standalone/router.ts) says nothing of ${event}.`)
    this.#closed.push(listener)
    return this
  }
  close() {
    for (const listener of this.#closed) listener()
  }
}

/** A router: app takes the routes as Express does, handle answers a request, routes lists what was registered. */
export function createRouter({ onError, noRoute, around }: RouterOptions) {
  const layers: Layer[] = []
  const routes: { method: string; path: string; pattern: RegExp }[] = []

  const route =
    (method: string) =>
    (path: string, ...handlers: Handler[]) => {
      const { pattern, names } = patternOf(path, false)
      routes.push({ method, path, pattern })
      for (const handler of handlers) layers.push({ method, pattern, names, handler })
    }
  const app = {
    get: route('GET'),
    post: route('POST'),
    put: route('PUT'),
    delete: route('DELETE'),
    /** Middleware: for every request, or those whose path begins with a path. (req.path stays the whole path.) */
    use: (first: string | Handler, ...rest: Handler[]) => {
      const { pattern, names } = typeof first === 'string' ? patternOf(first, true) : { pattern: /^/, names: [] }
      for (const handler of typeof first === 'string' ? rest : [first, ...rest]) layers.push({ pattern, names, handler })
    },
  }

  async function handle({ method, url, headers, body }: ApiRequest): Promise<ApiAnswer> {
    const [path, search = ''] = url.split('#')[0].split(/\?(.*)/s)
    const sent = new Headers(headers)
    const req = { method, url, originalUrl: url, path, query: queryOf(search), params: {}, body, get: (name: string) => sent.get(name) ?? undefined }
    const answer = new Answer()
    const request = req as unknown as Request
    const asResponse = (answer: Answer) => answer as unknown as Response

    // Every handler's own end is waited for, also after the answer: the next request begins only then (turns.ts).
    const running: Promise<unknown>[] = []
    const failIn = (answer: Answer) => {
      const fail = (error: unknown) => {
        // (After the answer there is nobody to tell but the log; Express would break off the connection.)
        if (answer.headersSent) return console.error(`${method} ${path}: failed after its answer:`, error)
        onError(error as Error, request, asResponse(answer), fail)
      }
      return fail
    }
    const fail = failIn(answer)
    const from = (at: number): void => {
      try {
        for (let i = at; i < layers.length; i++) {
          const layer = layers[i]
          const params = layer.method === undefined || layer.method === method ? paramsIn(layer, path) : undefined
          if (!params) continue
          req.params = params
          const result = layer.handler(request, asResponse(answer), (error) => (error ? fail(error) : from(i + 1)))
          if (result instanceof Promise) running.push(result.catch(fail))
          return
        }
        noRoute(request, asResponse(answer), fail)
      } catch (error) {
        fail(error)
      }
    }
    try {
      return await around(request, async () => {
        from(0)
        const given = await answer.sent
        while (running.length) await running.shift()
        return given
      })
    } catch (error) {
      // Before the handlers, or after them: what they answered has not happened (transaction.ts), and nobody has it yet.
      const failed = new Answer()
      failIn(failed)(error)
      return await failed.sent
    } finally {
      answer.close()
    }
  }

  return { app: app as unknown as Express, handle, routes }
}
