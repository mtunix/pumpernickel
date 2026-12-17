import { parseCookies, setCookie } from './cookies.ts'
import { hashToken, isToken, newToken } from './tokens.ts'

test('the Cookie header: pairs by ";", the first of a name wins, quotes and %-escapes undone, junk skipped', () => {
  expect([...parseCookies(undefined)]).toEqual([])
  expect([...parseCookies('')]).toEqual([])
  expect(Object.fromEntries(parseCookies('pn_device=abc; theme=rye; pn_device=other'))).toEqual({ pn_device: 'abc', theme: 'rye' })
  expect(Object.fromEntries(parseCookies(' a = "quoted" ;b=%41%42; c=%zz; novalue; =nameless; d='))).toEqual({ a: 'quoted', b: 'AB', c: '%zz', d: '' })
  expect(Object.fromEntries(parseCookies('t=a=b'))).toEqual({ t: 'a=b' })
})

test('Set-Cookie: HttpOnly, SameSite=Lax, Path=/ by default; Secure only when asked; Max-Age 0 deletes', () => {
  expect(setCookie('pn_device', 'tok-en_1', { maxAge: 86_400, secure: false })).toBe('pn_device=tok-en_1; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax')
  expect(setCookie('pn_device', 'x', { maxAge: 10.7, secure: true })).toBe('pn_device=x; Path=/; Max-Age=10; HttpOnly; SameSite=Lax; Secure')
  expect(setCookie('pn_device', '', { maxAge: 0, secure: true })).toBe(
    'pn_device=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax; Secure',
  )
  expect(() => setCookie('pn_device', 'a;b', { maxAge: 1, secure: false })).toThrow()
  expect(() => setCookie('pn device', 'a', { maxAge: 1, secure: false })).toThrow()
})

test('tokens: 32 random bytes as 43 characters of base64url, stored as their SHA-256', () => {
  const { token, hash } = newToken()
  expect(isToken(token)).toBe(true)
  expect(Buffer.from(token, 'base64url')).toHaveLength(32)
  expect(hash).toBe(hashToken(token))
  expect(hash).toMatch(/^[0-9a-f]{64}$/)
  expect(newToken().token).not.toBe(token)
  for (const bad of [undefined, 1, '', 'short', `${token}x`, `${token.slice(0, 42)}=`, `${token.slice(0, 42)}/`]) expect(isToken(bad), String(bad)).toBe(false)
})
