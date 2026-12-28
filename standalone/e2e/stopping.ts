// A worker of the app that stops dead at a write to the browser's files, so that closing its tab kills it exactly there
// (backup.spec.ts). The web server puts this before the worker's own code for a browser with the cookie `stopping`, as
// not every browser lets a test change what a worker loads.
import type { BrowserContext, Page } from '@playwright/test'

export const stoppingCode = `
  const { write } = FileSystemSyncAccessHandle.prototype
  const channel = new BroadcastChannel('stop')
  let left = Infinity
  channel.onmessage = ({ data }) => {
    if (typeof data !== 'number') return
    left = data
    channel.postMessage('armed')
  }
  FileSystemSyncAccessHandle.prototype.write = function (...given) {
    if (--left > 0) return write.apply(this, given)
    channel.postMessage('stopped')
    while (true);
  };`

/** For the pages opened from now on. Answers with stopAt: the next restore stops at its nth write, and what it answers waits for that. */
export async function stoppingWorkers(context: BrowserContext) {
  await context.addInitScript(() => {
    ServiceWorkerContainer.prototype.register = () => new Promise(() => {}) // (it would serve the worker's code without)
    document.cookie = 'stopping=1; path=/'
  })
  return async (page: Page, nth: number) => {
    const stopped = await page.evaluateHandle(async (nth) => {
      const channel = new BroadcastChannel('stop')
      const heard = (word: string) => new Promise<true>((resolve) => channel.addEventListener('message', ({ data }) => data === word && resolve(true)))
      const [armed, stopped] = [heard('armed'), heard('stopped')]
      // (Again until it is heard: the page may be there before its worker.)
      const asking = setInterval(() => channel.postMessage(nth), 50)
      await armed
      clearInterval(asking)
      return { stopped, channel }
    }, nth)
    return () => stopped.evaluate(({ stopped }) => stopped)
  }
}
