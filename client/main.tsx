import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { api } from './api.ts'
import { refreshOfflineData } from './offline/local-data.ts'
import { startSync } from './offline/queue.ts'
import { onSynced } from './offline/status.ts'
import { registerServiceWorker } from './offline/updates.ts'
import { watchKeyboard } from './keyboard.ts'
import { startTheme } from './theme.ts'
import './styles.css'

// The chosen colour theme, light or dark as the phone is.
startTheme()
watchKeyboard()

createRoot(document.getElementById('root')!).render(<App />)

// Offline: send what is waiting, keep your foods and combos on the phone, and the service worker (built app only).
startSync()
const refresh = () => refreshOfflineData(api.get)
refresh()
onSynced(refresh)
if (import.meta.env.PROD) registerServiceWorker()
