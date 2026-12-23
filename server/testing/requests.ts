// A request to the app as its client sends one, and its answer checked: for the tests that send many requests and
// record or compare the answers (databases.test.ts, isolation.test.ts). Such a test that never looked at the status
// compared, for months, the CSRF guard's 403s on every database where it meant to compare what the routes do.
import request from 'supertest'

export type Method = 'get' | 'put' | 'post' | 'delete'

/** status: the answer the test means (a refusal, spelled out); none: any 2xx. */
export type Expected = { status?: number }

/** Fails the test unless answer's status is 2xx, or status if given; label ("PUT /api/… {…}") names the request. */
export function expectStatus(label: string, answer: { status: number; text: string }, status?: number) {
  if (status === undefined ? answer.status < 200 || answer.status > 299 : answer.status !== status)
    throw new Error(`${label} answered ${answer.status}, not ${status ?? '2xx'}: ${answer.text}`)
}

/**
 * method path on app, Content-Type: application/json with a body or without, as client/offline/http.ts sends every
 * request (the CSRF guard asks it of a change: auth/csrf.ts); body: sent as JSON (a string as it is, JSON written by
 * hand). The answer, once it is 2xx or expected.status; any other fails the test with the request (its body cut at 200
 * characters: a test may send one path many times) and what the server said.
 */
export async function send(app: Parameters<typeof request>[0], method: Method, path: string, body?: unknown, expected: Expected = {}) {
  const req = request(app)[method](path).set('Content-Type', 'application/json')
  const answer = body === undefined ? await req : await req.send(body as object | string)
  const sent = body === undefined ? '' : ` ${(typeof body === 'string' ? body : JSON.stringify(body)).slice(0, 200)}`
  expectStatus(`${method.toUpperCase()} ${path}${sent}`, answer, expected.status)
  return answer
}
