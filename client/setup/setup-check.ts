// Whether the app opens the first-run setup (App, once per start).
import { send } from '../offline/http.ts'

/**
 * True only when the server itself says the setup is still needed. Offline, an answer the service worker saved
 * earlier, or any failure: false, so the normal app opens (never a loop back to /welcome without a connection).
 */
export async function setupNeeded(): Promise<boolean> {
  try {
    const response = await send('GET', '/api/setup')
    if (response.headers.get('X-Served-From') === 'cache') return false
    return (await response.json()).needed === true
  } catch {
    return false
  }
}
