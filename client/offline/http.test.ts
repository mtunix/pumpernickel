import { retryAfterOf } from './http.ts'

const answer = (headers: Record<string, string>) => new Response(null, { status: 429, headers })

test('the wait after a 429: Retry-After in seconds or as a date, else the RateLimit reset, else a minute', () => {
  expect(retryAfterOf(answer({ 'Retry-After': '42' }))).toBe(42)
  const inTwoMinutes = new Date(Date.now() + 120_000).toUTCString()
  expect(retryAfterOf(answer({ 'Retry-After': inTwoMinutes }))).toBeGreaterThanOrEqual(119)
  expect(retryAfterOf(answer({ 'Retry-After': inTwoMinutes }))).toBeLessThanOrEqual(120)
  expect(retryAfterOf(answer({ RateLimit: '"general"; r=0; t=17' }))).toBe(17)
  expect(retryAfterOf(answer({}))).toBe(60)
})
