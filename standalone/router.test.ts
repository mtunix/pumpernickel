// The router in place of Express (router.ts), beside Express itself: the same routes on both, the same requests, the
// same answers. (What the features' routes answer on it: same.test.ts.)
import express, { type Express } from 'express'
import request from 'supertest'
import { createRouter } from './router.ts'

/** Routes as the features write them: every way of answering they use. */
function register(app: Express) {
  app.use((req, res, next) => {
    res.set('X-Seen', String(req.get('x-asked')))
    next()
  })
  app.get('/api/things/:id/parts/:part', (req, res) => void res.json({ params: { ...req.params }, query: { ...req.query }, path: req.path }))
  app.post('/api/things', (req, res) => void res.status(201).json({ url: req.url, method: req.method }))
  app.put('/api/things/:id', (_req, res) => void res.status(204).end())
  app.delete('/api/things/:id', (_req, res) => void res.status(204).json({ left: 'out' }))
  app.use('/api/days/:date', (req, res, next) => {
    if (req.params.date === 'never') return res.status(400).json({ error: 'no such day' })
    res.locals.date = req.params.date
    next()
  })
  app.get('/api/days/:date', async (req, res) => res.json({ date: req.params.date, seen: res.locals.date }))
  app.get('/api/days/:date/note', (_req, res) => void res.type('text/csv').send('a,b\n1,2'))
  app.get('/api/file', (_req, res) => void res.attachment('all.json').send(JSON.stringify({ all: true })))
  app.get('/api/named', (_req, res) => void res.attachment('two words.csv').send('a,b'))
  app.get('/api/sheet', (_req, res) => void res.attachment('sets.csv').send('a,b'))
  app.get('/api/text', (_req, res) => void res.send('hello'))
  app.get('/api/number', (_req, res) => void res.send(7 as never))
  const guard = (req: express.Request, res: express.Response, next: express.NextFunction) =>
    req.query.ok ? next() : void res.status(403).json({ error: 'no' })
  app.get('/api/guarded', guard, (_req, res) => void res.json({ in: true }))
  app.get('/api/throws', () => {
    throw new Error('thrown')
  })
  app.get('/api/rejects', async () => {
    await Promise.resolve()
    throw new Error('rejected')
  })
  app.get('/api/hands-on', (_req, _res, next) => next(new Error('handed on')))
}

const onError = (error: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
  void res.status(error.status ?? 500).json({ error: error.message })
const noRoute = (_req: express.Request, res: express.Response) => void res.status(404).json({ error: 'no route' })

function both() {
  const app = express()
  register(app)
  app.use(noRoute)
  app.use(onError)
  const router = createRouter({ onError, noRoute, around: (_req, go) => go() })
  register(router.app)
  return { app, router }
}

const compared = ['content-type', 'content-disposition', 'x-seen']

test.each([
  ['get', '/api/things/7/parts/two?a=1&b=x+y&b=%C3%A4&empty='],
  ['get', '/API/Things/7/Parts/Two/'], // whatever the case, a slash at the end
  ['get', '/api/things/a%2Fb/parts/%C3%BC'],
  ['get', '/api/things/7/parts/%E0%A4%A'], // a % that stands for nothing
  ['get', '/api/things/7/parts'],
  ['get', '/api/things//parts/two'],
  ['get', '/api/things/7/parts/two//'],
  ['post', '/api/things?x=1'],
  ['get', '/api/things'],
  ['put', '/api/things/7'],
  ['delete', '/api/things/7'],
  ['get', '/api/days/2026-12-28'],
  ['get', '/api/days/never'],
  ['get', '/api/days/never/note'],
  ['get', '/api/days/2026-12-28/note'],
  ['get', '/api/days/%E0'],
  ['get', '/api/file'],
  ['get', '/api/sheet'],
  ['get', '/api/named'],
  ['get', '/api/text'],
  ['get', '/api/number'],
  ['get', '/api/guarded'],
  ['get', '/api/guarded?ok=1'],
  ['get', '/api/throws'],
  ['get', '/api/rejects'],
  ['get', '/api/hands-on'],
  ['get', '/other'],
] as const)('%s %s is answered as Express answers it', async (method, url) => {
  const { app, router } = both()
  const express = await request(app)[method](url).set('X-Asked', 'yes').buffer(true)
  const answer = await router.handle({ method: method.toUpperCase(), url, headers: { 'x-asked': 'yes' } })
  const headersOf = (headers: Record<string, unknown>) => Object.fromEntries(compared.map((name) => [name, headers[name]]))
  expect({ status: answer.status, body: answer.body ?? '', headers: headersOf(answer.headers) }).toEqual({
    status: express.status,
    body: express.text ?? '',
    headers: headersOf(express.headers),
  })
})

test('an error after the answer was put off goes to the error handler too', async () => {
  // As idempotency.ts does it: res.send replaced, the answer stored first, next(error) when that fails.
  const { router } = both()
  router.app.get('/api/late', (_req, res, next) => {
    const send = res.send.bind(res)
    res.send = (body) => {
      res.send = send // (only the route's own answer is stored)
      void Promise.resolve(body).then(() => next(new Error('not stored')))
      return res
    }
    res.json({ fine: true })
  })
  expect(await router.handle({ method: 'GET', url: '/api/late', headers: {} })).toMatchObject({ status: 500, body: '{"error":"not stored"}' })
})

test('a request is over only when its handlers are, also after the answer', async () => {
  const { router } = both()
  const done: string[] = []
  router.app.get('/api/goes-on', async (_req, res) => {
    res.on('close', () => done.push('closed'))
    res.json({})
    await new Promise((resolve) => setTimeout(resolve, 5))
    done.push('handler')
  })
  await router.handle({ method: 'GET', url: '/api/goes-on', headers: {} })
  expect(done).toEqual(['handler', 'closed'])
})

test('a path it does not know how to match is refused when the route is registered', () => {
  const { router } = both()
  for (const path of ['/api/*rest', '/api/x{/:id}', 'api/x']) expect(() => router.app.get(path, () => {})).toThrow('has no paths like')
})
