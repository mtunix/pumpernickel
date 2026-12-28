// Asking the browser to keep the data when the device runs out of room (navigator.storage.persist), once there is some.
// Chromium and Safari decide by themselves, from how the app is used, and show nothing; Firefox asks the person, so
// there it is left to the button in More → Data (client/data/DeviceCard.tsx), which says what it is for. (MDN, "Storage
// quotas and eviction criteria", and WebKit's "Updates to Storage Policy", 2026-12-28.)
import { deviceOf } from '../client/common/user-agent.ts'

type Browser = { userAgent: string; storage?: Partial<Pick<StorageManager, 'persist' | 'persisted'>> }

/** Asks, unless the browser keeps the data already or would put the question to the person. No answer matters here. */
export async function askToKeepData({ userAgent, storage }: Browser = navigator) {
  // (Firefox on an iPhone is Safari's engine, and shows nothing either.)
  if (deviceOf(userAgent).browser === 'Firefox' && !/FxiOS/.test(userAgent)) return
  if (await storage?.persisted?.()) return
  await storage?.persist?.()
}
