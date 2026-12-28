// Registers the service worker (client/sw.js) and brings new versions in, so the phone never stays on an old build:
// - a version that was downloaded earlier (e.g. while the app was in the background after a deploy) takes over right
//   on the next launch, before anything is shown for long;
// - one found while the app is open shows "Reload" (status bar); it is checked when the app comes back to the front
//   and every hour.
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
      if (registration.waiting && container.controller) registration.waiting.postMessage('skipWaiting') // the next launch
      const track = (worker: ServiceWorker | null) =>
        worker?.addEventListener('statechange', () => {
          if (worker.state !== 'installed' || !container.controller) return
          if (document.visibilityState === 'hidden') return worker.postMessage('skipWaiting') // nobody is looking
          waiting = worker
          setStatus({ updateReady: true })
        })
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

/** "Reload": the new version takes over and the page reloads (controllerchange above). */
export function applyUpdate() {
  if (waiting) waiting.postMessage('skipWaiting')
  else location.reload()
}
