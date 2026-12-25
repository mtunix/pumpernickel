// A software authenticator for the tests (passkeys.test.ts, the client's): what a browser and a passkey provider
// answer to the options of POST /api/auth/passkeys/start, made with node:crypto only (an ES256 key on P-256 per
// credential, signatures in DER) and the WebAuthn byte layouts written out here, so the server's checks are tried
// against answers made independently of the library that checks them. Knobs make the answers wrong in one way each:
// another origin or RP ID, no user verification, a counter, a user handle, a key the server doesn't know.
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server'

const b64url = (bytes: Uint8Array | Buffer) => Buffer.from(bytes).toString('base64url')

/** A credential the authenticator holds: for an RP ID and a user handle, its key and its signature counter. */
export type FakeCredential = {
  id: string
  rpId: string
  userHandle: string
  privateKey: KeyObject
  /** The counter it sent last; step: what it adds at each use (0: a synced passkey, which sends 0 always). */
  counter: number
  step: number
  backedUp: boolean
  resident: boolean
}

/** How one answer is made (each knob makes it wrong in one way); the authenticator's defaults otherwise. */
export type Knobs = {
  origin?: string
  /** The page that shows the origin's in a frame (then the client data says crossOrigin). */
  topOrigin?: string
  rpId?: string
  /** User verification done (the UV flag). Default true. */
  uv?: boolean
  /** create: the counter the new credential starts at and its step (default 0 and 1); get: the counter sent this once. */
  counter?: number
  step?: number
  /** create: whether it is synced (BE and BS flags). Default false. */
  backedUp?: boolean
  /** create: whether it is a discoverable credential (found without an allow list). Default true. */
  resident?: boolean
  /** get: the user handle sent (base64url; null: none), instead of the credential's. */
  userHandle?: string | null
  /** get: signed with another key than the credential's. */
  foreignKey?: boolean
  /** create: the new credential's id (base64url; one another has, say); get: this credential, instead of the one the options or the RP ID choose. */
  credentialId?: string
  /** The ceremony's type in the client data, instead of webauthn.create / webauthn.get. */
  type?: string
}

export type FakeAuthenticator = {
  credentials: FakeCredential[]
  /** The answer to registration options (navigator.credentials.create): a new credential, kept. */
  create(options: PublicKeyCredentialCreationOptionsJSON, knobs?: Knobs): RegistrationResponseJSON
  /** The answer to authentication options (navigator.credentials.get), with a credential it holds; throws when it has none. */
  get(options: PublicKeyCredentialRequestOptionsJSON, knobs?: Knobs): AuthenticationResponseJSON
}

/** The COSE key (EC2, ES256, P-256) of an EC public key: CBOR map {1: 2, 3: -7, -1: 1, -2: x, -3: y}. */
function coseKey(privateKey: KeyObject) {
  const jwk = privateKey.export({ format: 'jwk' })
  return isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, new Uint8Array(Buffer.from(jwk.x!, 'base64url'))],
      [-3, new Uint8Array(Buffer.from(jwk.y!, 'base64url'))],
    ]),
  )
}

const flagsOf = (knobs: { uv: boolean; backedUp: boolean; attested: boolean }) =>
  0x01 | (knobs.uv ? 0x04 : 0) | (knobs.backedUp ? 0x08 | 0x10 : 0) | (knobs.attested ? 0x40 : 0)

/** authenticatorData: SHA-256(rpId) ‖ flags ‖ counter (uint32, big-endian) ‖ [AAGUID ‖ length of the id ‖ id ‖ COSE key]. */
function authenticatorData(rpId: string, flags: number, counter: number, attested?: { id: Buffer; cose: Uint8Array }) {
  const head = Buffer.alloc(37)
  createHash('sha256').update(rpId).digest().copy(head, 0)
  head.writeUInt8(flags, 32)
  head.writeUInt32BE(counter, 33)
  if (!attested) return head
  const length = Buffer.alloc(2)
  length.writeUInt16BE(attested.id.length)
  return Buffer.concat([head, Buffer.alloc(16), length, attested.id, Buffer.from(attested.cose)])
}

const clientData = (type: string, challenge: string, origin: string, topOrigin?: string) =>
  Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: topOrigin !== undefined, topOrigin }))

/** An authenticator answering for pages at origin (and RP ID rpId: origin's host by default). */
export function fakeAuthenticator(origin: string, rpId = new URL(origin).hostname): FakeAuthenticator {
  const credentials: FakeCredential[] = []
  return {
    credentials,
    create(options, knobs = {}) {
      const id = knobs.credentialId ? Buffer.from(knobs.credentialId, 'base64url') : randomBytes(16)
      const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
      const credential: FakeCredential = {
        id: b64url(id),
        rpId: knobs.rpId ?? options.rp.id ?? rpId,
        userHandle: options.user.id,
        privateKey,
        counter: knobs.counter ?? 0,
        step: knobs.step ?? 1,
        backedUp: knobs.backedUp ?? false,
        resident: knobs.resident ?? true,
      }
      const flags = flagsOf({ uv: knobs.uv ?? true, backedUp: credential.backedUp, attested: true })
      const authData = authenticatorData(credential.rpId, flags, credential.counter, { id, cose: coseKey(privateKey) })
      const attestationObject = isoCBOR.encode(
        new Map<string, unknown>([
          ['fmt', 'none'],
          ['attStmt', new Map()],
          ['authData', new Uint8Array(authData)],
        ]) as never,
      )
      credentials.push(credential)
      return {
        id: credential.id,
        rawId: credential.id,
        type: 'public-key',
        response: {
          clientDataJSON: b64url(clientData(knobs.type ?? 'webauthn.create', options.challenge, knobs.origin ?? origin, knobs.topOrigin)),
          attestationObject: b64url(attestationObject),
          transports: ['internal', 'hybrid'],
        },
        clientExtensionResults: {},
        authenticatorAttachment: 'platform',
      }
    },
    get(options, knobs = {}) {
      const wanted = options.rpId ?? rpId // (knobs.rpId: what it signs for, below)
      const allowed = (options.allowCredentials ?? []).map((allowedOne) => allowedOne.id)
      const credential = knobs.credentialId
        ? credentials.find((one) => one.id === knobs.credentialId)
        : credentials.findLast((one) => one.rpId === wanted && (allowed.length ? allowed.includes(one.id) : one.resident))
      if (!credential) throw Object.assign(new Error('The authenticator has no passkey for this site.'), { name: 'NotAllowedError' })
      credential.counter += credential.step
      const counter = knobs.counter ?? credential.counter
      const flags = flagsOf({ uv: knobs.uv ?? true, backedUp: credential.backedUp, attested: false })
      const authData = authenticatorData(knobs.rpId ?? credential.rpId, flags, counter)
      const data = clientData(knobs.type ?? 'webauthn.get', options.challenge, knobs.origin ?? origin, knobs.topOrigin)
      const key = knobs.foreignKey ? generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey : credential.privateKey
      const signature = sign('sha256', Buffer.concat([authData, createHash('sha256').update(data).digest()]), key) // DER
      const userHandle = knobs.userHandle === undefined ? credential.userHandle : knobs.userHandle
      return {
        id: credential.id,
        rawId: credential.id,
        type: 'public-key',
        response: {
          clientDataJSON: b64url(data),
          authenticatorData: b64url(authData),
          signature: b64url(signature),
          ...(userHandle !== null && { userHandle }),
        },
        clientExtensionResults: {},
        authenticatorAttachment: 'platform',
      }
    },
  }
}
