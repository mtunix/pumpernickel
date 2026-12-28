// The browser's offer to install the app (Chrome and its kin: beforeinstallprompt), kept for the button that makes use
// of it (data/DeviceCard.tsx), in place of the browser's own banner. Others have it in their menu, and say nothing.
import { useSyncExternalStore } from 'react'

type InstallPrompt = Event & { prompt: () => Promise<unknown> }

let offer: InstallPrompt | undefined
const listeners = new Set<() => void>()
function set(next: InstallPrompt | undefined) {
  offer = next
  for (const listener of listeners) listener()
}

/** Listens for the offer, from the start on: it comes once, soon after the page is loaded. */
export function watchInstallOffer() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    set(event as InstallPrompt)
  })
  window.addEventListener('appinstalled', () => set(undefined))
}

/** Installs the app (the browser asks first), if the browser offers it now. */
export function useInstall() {
  const offered = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => offer,
  )
  return (
    offered &&
    (async () => {
      set(undefined) // (an offer can be used once)
      await offered.prompt()
    })
  )
}
