// Whether the app opens the first-run setup (App, once per start).
import { answerTo } from '../offline/http.ts'

/**
 * True only when the server itself says the setup is still needed. Offline, an answer the service worker saved
 * earlier, or any failure: false, so the normal app opens (never a loop back to /welcome without a connection).
 */
export async function setupNeeded(): Promise<boolean> {
  try {
    const { data, savedCopy } = await answerTo<{ needed: boolean }>('GET', '/api/setup')
    return !savedCopy && data.needed === true
  } catch {
    return false
  }
}
