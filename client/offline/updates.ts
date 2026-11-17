// Registers the service worker (client/sw.js) and brings new versions in, so the phone never stays on an old build:
// - a version that was downloaded earlier (e.g. while the app was in the background after a deploy) takes over right
//   on the next launch, before anything is shown for long;
// - one found while the app is open shows "Reload" (status bar); it is checked when the app comes back to the front
//   and every hour.
import { setStatus } from './status.ts'

let waiting: ServiceWorker | null = null

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  const container = navigator.serviceWorker
  const hadController = !!container.controller // the very first install needs no reload
  let reloading = false
  container.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return
    reloading = true
    location.reload()
  })

  container
    .register('/sw.js')
    .then((registration) => {
      if (registration.waiting && container.controller) registration.waiting.postMessage('skipWaiting') // the next launch
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing
        worker?.addEventListener('statechange', () => {
          if (worker.state !== 'installed' || !container.controller) return
          if (document.visibilityState === 'hidden') return worker.postMessage('skipWaiting') // nobody is looking
          waiting = worker
          setStatus({ updateReady: true })
        })
      })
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
