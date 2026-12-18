// The signed cookies of a sign-in flow (an OIDC provider's: oidc.ts, pn_oidc; a passkey's: passkeys.ts, pn_passkey):
// what the flow is for, kept by the browser between its two requests and signed with a key of this instance
// (HMAC-SHA256), so that it can't be changed or made up. Not encrypted: what is in it is the browser's own (the
// challenge it is given anyway, a link's token it came with). The payload names its purpose, so a value signed for one
// kind of flow never opens as another (each kind has its own key as well), and its end, so an old one opens as none.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/core'
import { getInstanceSetting, InstanceSetting, type InstanceKey } from '../settings/settings.ts'

/** What a sealed value is for: the kind of flow, inside the signed payload. */
export type Purpose = 'oidc' | 'passkey'

/** The instance's keys of the flow cookies (instance_settings): made once, never shown, logged or exported. */
export type KeyName = Extract<InstanceKey, 'oidc_state_key' | 'passkey_flow_key'>

/** The key name (instance_settings): 32 random bytes made at its first use, the same from then on. */
export async function instanceKey(em: EntityManager, name: KeyName): Promise<Buffer> {
  const stored = await getInstanceSetting<string>(em, name)
  if (stored) return Buffer.from(stored, 'base64url')
  try {
    await em.fork().insert(InstanceSetting, { key: name, value: JSON.stringify(randomBytes(32).toString('base64url')) })
  } catch {
    // made meanwhile by another request: that one counts
  }
  return Buffer.from((await getInstanceSetting<string>(em.fork(), name))!, 'base64url')
}

const sign = (key: Buffer, payload: string) => createHmac('sha256', key).update(payload).digest('base64url') // 43 characters

/**
 * A cookie's value for flow (which says when it ends, in ms): the flow with its purpose as base64url JSON, then its
 * signature (43 characters, no separator: a cookie value).
 */
export function sealed(key: Buffer, purpose: Purpose, flow: { expires: number }) {
  const payload = Buffer.from(JSON.stringify({ ...flow, purpose })).toString('base64url')
  return payload + sign(key, payload)
}

/**
 * The flow of a cookie's value, if it is one this instance signed with key for purpose and it hasn't ended at now;
 * else undefined.
 */
export function opened<Flow extends { expires: number }>(key: Buffer, purpose: Purpose, value: string | undefined, now: number): Flow | undefined {
  if (!value || value.length <= 43 || value.length > 4000) return undefined
  const payload = value.slice(0, -43)
  const given = Buffer.from(value.slice(-43))
  const expected = Buffer.from(sign(key, payload))
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined
  try {
    const { purpose: signedFor, ...flow } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Flow & { purpose?: unknown }
    return signedFor === purpose && typeof flow.expires === 'number' && flow.expires > now ? (flow as unknown as Flow) : undefined
  } catch {
    return undefined
  }
}
