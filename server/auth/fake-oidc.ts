// For tests: a small OpenID Connect provider on 127.0.0.1 (no package: express and node:crypto): discovery, its keys
// (JWKS), authorize (signs in whoever the test says, and sends the browser back with a code), token (checks the
// client's secret, the redirect URI and the PKCE verifier; answers an ID token signed with RS256 or ES256) and
// userinfo. What it does wrong on purpose (another issuer, audience, nonce, an expired token, a key not in its JWKS,
// answering a code twice, being down, not asking again on prompt=login / max_age=0, no auth_time) the test sets in
// `behave`.
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import express from 'express'

/** The person signed in at the provider. */
export type ProviderUser = { sub: string; email?: string; name?: string; preferred_username?: string }

type Behave = {
  /** Who signs in at the next authorize (none: the provider says access_denied, as when someone cancels). */
  user?: ProviderUser
  /** The discovery document answers 503. */
  down: boolean
  /** A code can be exchanged more than once (a provider that doesn't keep track). */
  reuseCodes: boolean
  /** The ID token's algorithm. */
  alg: 'RS256' | 'ES256'
  /** Claims of the ID token made wrong: iss, aud, nonce, exp (seconds), and signed with a key not in the JWKS. */
  iss?: string
  aud?: string
  nonce?: string
  exp?: number
  foreignKey?: boolean
  /** userinfo's e-mail address (none: the ID token has the user's). */
  userinfoEmail?: string
  /**
   * When the person signed in at the provider (auth_time, seconds; default an hour before the authorize): a provider
   * keeps its own session. prompt=login or max_age=0 asks them again (auth_time: then), unless ignoresPrompt.
   */
  signedInAt?: number
  ignoresPrompt?: boolean
  /** Discovery is answered only once this is over. */
  slow?: Promise<void>
  /** The ID token without auth_time. */
  noAuthTime?: boolean
}

export type FakeProvider = Awaited<ReturnType<typeof startFakeProvider>>

const b64url = (data: Buffer | string) => Buffer.from(data).toString('base64url')

/** The provider, listening; clientId/clientSecret: the one client it knows. Closed with close(). */
export async function startFakeProvider(clientId: string, clientSecret: string) {
  const keys: Record<Behave['alg'], { privateKey: KeyObject; publicKey: KeyObject }> = {
    RS256: generateKeyPairSync('rsa', { modulusLength: 2048 }),
    ES256: generateKeyPairSync('ec', { namedCurve: 'P-256' }),
  }
  const foreign = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const behave: Behave = { down: false, reuseCodes: false, alg: 'RS256' }
  /** What it was sent: the authorize requests' parameters and the token requests' forms. */
  const seen = { authorize: [] as URLSearchParams[], token: [] as URLSearchParams[] }
  const codes = new Map<string, { user: ProviderUser; nonce?: string; challenge?: string; method?: string; redirectUri: string; authTime: number }>()
  const tokens = new Map<string, ProviderUser>()
  let issuer = ''

  function jwt(claims: Record<string, unknown>) {
    const alg = behave.alg
    const header = b64url(JSON.stringify({ alg, kid: alg, typ: 'JWT' }))
    const payload = b64url(JSON.stringify(claims))
    const key = behave.foreignKey ? foreign.privateKey : keys[alg].privateKey
    const signature = sign('sha256', Buffer.from(`${header}.${payload}`), alg === 'ES256' ? { key, dsaEncoding: 'ieee-p1363' } : key)
    return `${header}.${payload}.${b64url(signature)}`
  }

  const app = express()
  app.use(express.urlencoded({ extended: false }))
  app.get('/.well-known/openid-configuration', async (_req, res) => {
    if (behave.down) return void res.status(503).end()
    await behave.slow
    res.json({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      userinfo_endpoint: `${issuer}/userinfo`,
      jwks_uri: `${issuer}/jwks`,
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256', 'ES256'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
      scopes_supported: ['openid', 'profile', 'email'],
    })
  })
  app.get('/jwks', (_req, res) => {
    res.json({ keys: (['RS256', 'ES256'] as const).map((alg) => ({ ...keys[alg].publicKey.export({ format: 'jwk' }), kid: alg, alg, use: 'sig' })) })
  })
  app.get('/authorize', (req, res) => {
    const query = new URL(req.originalUrl, issuer).searchParams
    seen.authorize.push(query)
    const back = new URL(query.get('redirect_uri') ?? '')
    if (query.get('state')) back.searchParams.set('state', query.get('state')!)
    if (!behave.user || query.get('client_id') !== clientId) {
      back.searchParams.set('error', 'access_denied')
      return void res.redirect(back.href)
    }
    const code = randomBytes(16).toString('base64url')
    const now = Math.floor(Date.now() / 1000)
    const again = !behave.ignoresPrompt && ((query.get('prompt') ?? '').split(' ').includes('login') || query.get('max_age') === '0')
    const authTime = again ? now : (behave.signedInAt ?? now - 3600)
    codes.set(code, {
      user: behave.user,
      nonce: query.get('nonce') ?? undefined,
      challenge: query.get('code_challenge') ?? undefined,
      method: query.get('code_challenge_method') ?? undefined,
      redirectUri: query.get('redirect_uri')!,
      authTime,
    })
    back.searchParams.set('code', code)
    res.redirect(back.href)
  })
  app.post('/token', (req, res) => {
    const form = new URLSearchParams(req.body as Record<string, string>)
    seen.token.push(form)
    // client_secret_basic (each part form-encoded, RFC 6749 2.3.1) or client_secret_post.
    const basic = /^Basic (.+)$/.exec(req.get('Authorization') ?? '')
    const [id, secret] = basic
      ? Buffer.from(basic[1], 'base64')
          .toString()
          .split(':')
          .map((part) => decodeURIComponent(part.replace(/\+/g, ' ')))
      : [form.get('client_id'), form.get('client_secret')]
    if (id !== clientId || secret !== clientSecret) return void res.status(401).json({ error: 'invalid_client' })
    const entry = codes.get(form.get('code') ?? '')
    if (!entry || form.get('grant_type') !== 'authorization_code' || form.get('redirect_uri') !== entry.redirectUri)
      return void res.status(400).json({ error: 'invalid_grant' })
    const verifier = form.get('code_verifier') ?? ''
    if (entry.method !== 'S256' || b64url(createHash('sha256').update(verifier).digest()) !== entry.challenge)
      return void res.status(400).json({ error: 'invalid_grant', error_description: 'PKCE' })
    if (!behave.reuseCodes) codes.delete(form.get('code')!)
    const now = Math.floor(Date.now() / 1000)
    const { sub, email, name, preferred_username } = entry.user
    const accessToken = randomBytes(16).toString('base64url')
    tokens.set(accessToken, entry.user)
    res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 300,
      id_token: jwt({
        iss: behave.iss ?? issuer,
        sub,
        aud: behave.aud ?? clientId,
        iat: now,
        exp: behave.exp ?? now + 300,
        nonce: behave.nonce ?? entry.nonce,
        ...(!behave.noAuthTime && { auth_time: entry.authTime }),
        ...(email && { email }),
        ...(name && { name }),
        ...(preferred_username && { preferred_username }),
      }),
    })
  })
  app.get('/userinfo', (req, res) => {
    const user = tokens.get((req.get('Authorization') ?? '').replace(/^Bearer /, ''))
    if (!user) return void res.status(401).end()
    res.json({ sub: user.sub, ...(behave.userinfoEmail && { email: behave.userinfoEmail }) })
  })

  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    issuer,
    behave,
    seen,
    close: () => new Promise<void>((done) => server.close(() => done())),
  }
}
