// Registers the service worker (client/sw.js) and brings new versions in, so the phone never stays on an old build:
// - a version that was downloaded earlier (e.g. while the app was in the background after a deploy) takes over right
//   on the next launch, before anything is shown for long;
// - one found while the app is open shows "Reload" (status bar); it is checked when the app comes back to the front
//   and every hour.
// Taking over loads every open page of the app anew, so it does neither by itself while another page is in view, where
// something may be half typed: "Reload" shows then.
import { fileUrl } from '../common/base.ts'
import { setStatus } from './status.ts'

let waiting: ServiceWorker | null = null

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  const container = navigator.serviceWorker
  // The very first worker taking over (no controller before) needs no reload; every later one does, also in the
  // session that installed the first worker (so a version brought in later never runs under the old page).
  let controller = container.controller
  let reloading = false
  container.addEventListener('controllerchange', () => {
    const before = controller
    controller = container.controller
    if (!before || reloading) return
    reloading = true
    location.reload()
  })

  container
    .register(fileUrl('sw.js'))
    .then((registration) => {
      const ready = (worker: ServiceWorker) => {
        waiting = worker
        setStatus({ updateReady: true })
      }
      const left = registration.waiting
      if (left && container.controller) {
        left.postMessage('skipWaitingUnseen') // the next launch
        setTimeout(() => registration.waiting === left && ready(left), 3000) // (it did not: another page is in view)
      }
      const track = (worker: ServiceWorker | null) => {
        // (Asked now: WebKit may say that the very first worker is installed only once that one has taken over.)
        const first = !container.controller
        worker?.addEventListener('statechange', () => {
          if (worker.state !== 'installed' || first) return
          if (document.visibilityState === 'hidden') worker.postMessage('skipWaitingUnseen') // nobody is looking
          ready(worker)
        })
      }
      track(registration.installing) // found by the browser's own check on this launch, before we listened
      registration.addEventListener('updatefound', () => track(registration.installing))
      const check = () => registration.update().catch(() => {})
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
      setInterval(check, 3_600_000)
    })
    .catch((error) => console.warn('service worker: not registered', error))
}

/**
 * For a page that is older than the app's data (standalone/tabs.ts): loads the newest version there is. The service
 * worker would give this page its old one again, so the new one is fetched first, and takes over.
 */
export async function reloadNewest() {
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined)
  await registration?.update().catch(() => {})
  const newer = registration?.waiting ?? registration?.installing
  if (!newer || !navigator.serviceWorker.controller) return location.reload()
  const takeOver = () => newer.postMessage('skipWaiting') // (the page reloads then: controllerchange above)
  if (newer.state === 'installed') takeOver()
  else newer.addEventListener('statechange', () => newer.state === 'installed' && takeOver())
}

/** "Reload": the new version takes over and the page reloads (controllerchange above). */
export function applyUpdate() {
  if (waiting) waiting.postMessage('skipWaiting')
  else location.reload()
}
