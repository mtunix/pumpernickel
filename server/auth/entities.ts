// The tables of signing in (docs/reference/accounts.md, "Accounts and sign-in"): devices, sessions, invites,
// identities, passkeys, known devices, API tokens. They are the instance's, not anyone's data: no owner() (owner.ts),
// so the owner filter doesn't apply to them, no export has them, and no route of someone's data reaches them (only
// server/auth/ reads and writes them). Their column for the person is user_id like everywhere, but the property is
// personId, not userId: userId is what marks a table as someone's data (owner.ts isOwned), which these are not. Tokens
// are never stored, only their SHA-256 (tokens.ts).
import { defineEntity, p, type InferEntity } from '@mikro-orm/core'
import { User } from '../platform/users.ts'
import type { InstanceKey } from '../settings/index.ts'

/**
 * A browser (a device cookie, pn_device): the hash of its token, which browser it said it was, and whose of its
 * sessions answers its requests (activePersonId; none when nobody is signed in on it, or the person signed out).
 */
export const Device = defineEntity({
  name: 'Device',
  tableName: 'devices',
  properties: {
    id: p.uuid().primary(),
    tokenHash: p.text().unique(),
    userAgent: p.text().nullable(),
    activePersonId: () => p.manyToOne(User).mapToPk().fieldName('active_user_id').nullable().deleteRule('set null').updateRule('no action'),
    createdAt: p.text(), // ISO timestamp
    lastUsedAt: p.text(), // ISO timestamp, written at most once a minute
  },
})

/**
 * A person signed in on a device: one per person and device (a device can hold several people; its active one
 * answers). Ends SESSION_DAYS after lastUsedAt, and at expiresAt (a year after signing in) at the latest. method: how
 * the person signed in ('password', 'link' for the CLI's sign-in link, 'setup' for the admin's setup link, 'invite'
 * for an invite, 'reset' for a reset link, 'oidc' with the OpenID Connect provider, 'passkey' with a passkey, also
 * where a passkey completed an invite, the setup or a reset link). pinFailures: the wrong PINs tried for the person at
 * this device's account switcher since the last right one (auth/switch.ts; a new sign-in starts at 0). switchedInAt:
 * when the account switcher last made the person active on the device (not a sign-in): from then on the session is no
 * proof that the person is at the device (ways-in.ts), whoever switched. passkeyId, identityId: the passkey or the
 * OpenID Connect login the person signed in with (null for every other way, and for sessions from before they were
 * kept): removing that passkey or unlinking that login ends the session (passkeys.ts, oidc.ts).
 */
export const Session = defineEntity({
  name: 'Session',
  tableName: 'sessions',
  properties: {
    id: p.uuid().primary(),
    deviceId: () => p.manyToOne(Device).mapToPk().fieldName('device_id').deleteRule('cascade').updateRule('no action'),
    personId: () => p.manyToOne(User).mapToPk().fieldName('user_id').deleteRule('cascade').updateRule('no action'),
    method: p.text(),
    createdAt: p.text(), // ISO timestamp: signing in
    lastUsedAt: p.text(), // ISO timestamp, written at most once a minute
    expiresAt: p.text(), // ISO timestamp: the latest end, whatever the use
    pinFailures: p.integer().default(0), // wrong PINs in a row at the account switcher (switch.ts): the fifth ends the session
    switchedInAt: p.text().nullable(), // ISO timestamp: the switcher made the person active on the device (switch.ts)
    passkeyId: p.uuid().nullable(), // the passkey signed in with (no foreign key: the passkey's removal ends the session)
    identityId: p.uuid().nullable(), // the OpenID Connect login signed in with (likewise)
  },
  uniques: [{ name: 'sessions_device_user_unique', properties: ['deviceId', 'personId'] }],
  indexes: [{ name: 'sessions_user', properties: ['personId'] }],
})

/**
 * A one-time link (links.ts): its token's hash, what it does (kind), for whom (personId) and by whom (createdBy), until
 * when, and when it was used (single use). 'setup': claims the first admin (printed at start); 'login': signs a person
 * in (the CLI's link); 'invite': makes a new person with role (an admin's; note: for whom, as the admin typed it;
 * personId: none until used, then who it made); 'reset': sets a person's password (an admin's link for them).
 */
export const Invite = defineEntity({
  name: 'Invite',
  tableName: 'invites',
  properties: {
    tokenHash: p.text().primary(),
    kind: p.text(),
    role: p.text().nullable(),
    note: p.text().nullable(),
    personId: () => p.manyToOne(User).mapToPk().fieldName('user_id').nullable().deleteRule('cascade').updateRule('no action'),
    createdBy: () => p.manyToOne(User).mapToPk().fieldName('created_by').nullable().deleteRule('set null').updateRule('no action'),
    createdAt: p.text(), // ISO timestamp
    expiresAt: p.text(), // ISO timestamp
    usedAt: p.text().nullable(), // ISO timestamp; set once
  },
  checks: [
    { name: 'invites_kind_check', expression: "kind IN ('invite', 'reset', 'login', 'setup')" },
    { name: 'invites_role_check', expression: "role IS NULL OR role IN ('admin', 'member')" },
  ],
  indexes: [{ name: 'invites_user', properties: ['personId'] }],
})

/**
 * A login of another system that signs a person in: an OpenID Connect provider's (provider: its issuer URL, subject:
 * its `sub` for the person) or a trusted proxy's (provider 'header', subject: the name its header gives, trimmed and
 * lower-case). The pair is the identity, never the e-mail address (kept for display only: providers let people change
 * it, and some let anyone claim any). A person can have several; one identity is one person's.
 */
export const Identity = defineEntity({
  name: 'Identity',
  tableName: 'identities',
  properties: {
    id: p.uuid().primary(),
    provider: p.text(),
    subject: p.text(),
    personId: () => p.manyToOne(User).mapToPk().fieldName('user_id').deleteRule('cascade').updateRule('no action'),
    email: p.text().nullable(),
    createdAt: p.text(), // ISO timestamp
  },
  uniques: [{ name: 'identities_provider_subject_unique', properties: ['provider', 'subject'] }],
  indexes: [{ name: 'identities_user', properties: ['personId'] }],
})

/** Identity.provider of the trusted proxy's names (AUTH=header); an OIDC provider's is its issuer, a URL. */
export const headerProvider = 'header'

/**
 * A person's passkey (a WebAuthn credential, auth/passkeys.ts): its id as the authenticator gave it (base64url; one
 * credential is one person's), the RP ID it was made for (PUBLIC_URL's host then: one made for another counts for
 * nothing), its public key (base64url of the COSE key), the signature counter it last sent (64 bits: an authenticator
 * may count up to 2^32 - 1, beyond Postgres's integer), the transports it said it has (a JSON array, or none), whether
 * it is synced (device_type multiDevice, backed_up), the name the person gave it, and when it was made and last used.
 */
export const Passkey = defineEntity({
  name: 'Passkey',
  tableName: 'passkeys',
  properties: {
    id: p.uuid().primary(),
    credentialId: p.text().unique(),
    personId: () => p.manyToOne(User).mapToPk().fieldName('user_id').deleteRule('cascade').updateRule('no action'),
    rpId: p.text(),
    publicKey: p.text(),
    counter: p.bigint('number'),
    transports: p.text().nullable(),
    deviceType: p.text(),
    backedUp: p.boolean(),
    name: p.text(),
    createdAt: p.text(), // ISO timestamp
    lastUsedAt: p.text().nullable(), // ISO timestamp
  },
  indexes: [{ name: 'passkeys_user', properties: ['personId'] }],
})

/**
 * A device a person has signed in on (known-devices.ts): the hash of its pn_known cookie's token, and when the person
 * last signed in there. Failed sign-ins for their username don't lock them out of it. One row per token and person;
 * the token is new at every sign-in on the device (the rows of the one before move to it).
 */
export const KnownDevice = defineEntity({
  name: 'KnownDevice',
  tableName: 'known_devices',
  properties: {
    id: p.uuid().primary(),
    tokenHash: p.text(),
    personId: () => p.manyToOne(User).mapToPk().fieldName('user_id').deleteRule('cascade').updateRule('no action'),
    createdAt: p.text(), // ISO timestamp
    lastSignInAt: p.text(), // ISO timestamp: the person's last sign-in on the device
  },
  uniques: [{ name: 'known_devices_token_user_unique', properties: ['tokenHash', 'personId'] }],
  indexes: [{ name: 'known_devices_user', properties: ['personId'] }],
})

/**
 * A person's API token: for a program (Claude's MCP adapter, a script) to reach their data. The SHA-256 of the token
 * (the token itself is never stored), the name its person gave it, what it may do (scope: 'read' only reads, 'write'
 * also changes), when it was made and last used (none until used), and until when it works (none: until it is
 * revoked). It goes with its person.
 */
export const ApiToken = defineEntity({
  name: 'ApiToken',
  tableName: 'api_tokens',
  properties: {
    id: p.uuid().primary(),
    personId: () => p.manyToOne(User).mapToPk().fieldName('user_id').deleteRule('cascade').updateRule('no action'),
    name: p.text(),
    tokenHash: p.text().unique(),
    scope: p.text(),
    createdAt: p.text(), // ISO timestamp
    lastUsedAt: p.text().nullable(), // ISO timestamp; none until used
    expiresAt: p.text().nullable(), // ISO timestamp; none: until revoked
  },
  checks: [{ name: 'api_tokens_scope_check', expression: "scope IN ('read', 'write')" }],
  indexes: [{ name: 'api_tokens_user', properties: ['personId'] }],
})

/** The sign-in tables: the instance's, nobody's data (not owned, not exported). */
export const signInEntities = [Device, Session, Invite, Identity, Passkey, KnownDevice, ApiToken]

/**
 * The instance's keys of the sign-in flows' cookies, in instance_settings (sealed.ts): made once, never shown, logged or
 * exported. A key not listed here can't be used, and those listed stay out of a standalone backup (standalone/backup.ts).
 */
export const signInKeys = ['oidc_state_key', 'passkey_flow_key'] as const satisfies readonly InstanceKey[]

export type DeviceRow = InferEntity<typeof Device>
export type SessionRow = InferEntity<typeof Session>
export type IdentityRow = InferEntity<typeof Identity>
export type PasskeyRow = InferEntity<typeof Passkey>
export type InviteKind = 'invite' | 'reset' | 'login' | 'setup'
export type SignedInWith = 'password' | 'link' | 'setup' | 'invite' | 'reset' | 'oidc' | 'passkey'
