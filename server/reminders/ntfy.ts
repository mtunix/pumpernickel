// ntfy, where the reminders are sent (https://ntfy.sh, or a server of one's own): which servers people may choose, and
// posting one message.

/** What the environment says about ntfy (docs/reference/reminders.md). */
export type NtfyEnv = { NTFY_URL?: string; NTFY_TOKEN?: string; NTFY_SERVERS?: string; APP_URL?: string }

/**
 * NTFY_SERVERS: the ntfy servers (their origins) people may choose for their reminders, comma- or space-separated,
 * besides NTFY_URL's, which is always one. Any other is refused when saved and never posted to: a server that sends
 * to any address someone types in would POST into its own network for them (a router's page, …) and tell them what
 * came back. Throws for an entry (or NTFY_URL) that isn't an http(s) address (main.ts: the start stops, as for a
 * typo elsewhere).
 */
export function ntfyServers(env: NtfyEnv) {
  const servers = (env.NTFY_SERVERS ?? '').split(/[\s,]+/).filter(Boolean)
  return [...servers, ...(env.NTFY_URL ? [env.NTFY_URL] : [])].map((text) => {
    let url: URL | undefined
    try {
      url = new URL(text)
    } catch {
      url = undefined
    }
    if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:'))
      throw new Error(`NTFY_URL and NTFY_SERVERS are ntfy servers (http:// or https:// addresses; NTFY_SERVERS comma-separated), not "${text}".`)
    return url.origin
  })
}

/** Whether url is on a server people may send reminders to (ntfyServers). */
export function ntfyAllowed(env: NtfyEnv, url: string) {
  try {
    return ntfyServers(env).includes(new URL(url).origin)
  } catch {
    return false
  }
}

/**
 * A header value as ntfy takes it: plain ASCII as it is, else RFC 2047 encoded ("Ernährungstagebuch", a
 * time of day named "Frühstück"): fetch sends header values as Latin-1 and refuses characters beyond it.
 */
const headerText = (text: string) => (/^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text).toString('base64')}?=`)

/** Whether url is on the server of NTFY_URL (the same origin): the one NTFY_TOKEN is for. */
function ntfyUrlServer(env: NtfyEnv, url: string) {
  try {
    return !!env.NTFY_URL && new URL(url).origin === new URL(env.NTFY_URL).origin
  } catch {
    return false
  }
}

export type NtfyMessage = { title: string; text: string; tags: string }

/**
 * Posts one message to ntfy. Throws when ntfy can't be reached or refuses it. NTFY_TOKEN only goes to NTFY_URL's
 * server: a server someone typed in (theirs, or anyone's) never gets the instance's token.
 */
export async function sendNtfy(fetcher: typeof fetch, env: NtfyEnv, url: string, topic: string, message: NtfyMessage) {
  const headers: Record<string, string> = { Title: headerText(message.title), Tags: message.tags }
  if (env.APP_URL) headers.Click = env.APP_URL // tapping the notification opens the app
  if (env.NTFY_TOKEN && ntfyUrlServer(env, url)) headers.Authorization = `Bearer ${env.NTFY_TOKEN}`
  const response = await fetcher(`${url.replace(/\/+$/, '')}/${encodeURIComponent(topic)}`, {
    method: 'POST',
    headers,
    body: message.text,
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`ntfy answered ${response.status}`)
}
