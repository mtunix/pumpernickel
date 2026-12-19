import { createRoot } from 'react-dom/client'
import { startAccount } from './accounts/account.ts'
import { api } from './common/api.ts'
import { languageReady } from './i18n/index.ts'
import { refreshOfflineData } from './offline/local-data.ts'
import { onDataShown } from './offline/person-data.ts'
import { startSync } from './offline/queue.ts'
import { onSynced } from './offline/status.ts'
import { registerServiceWorker } from './offline/updates.ts'
import { watchKeyboard } from './app/keyboard.ts'
import { Root } from './app/Root.tsx'
import { startTheme } from './common/theme.ts'
import './styles.css'

// The chosen colour theme, light or dark as the phone is.
startTheme()
watchKeyboard()

// The first render once the texts of the language kept on this device are there (German: a chunk of its own, i18n/).
void languageReady().then(() => createRoot(document.getElementById('root')!).render(<Root />))

// Who is signed in (the person of the last start at once, then the server's answer), and their data on the phone.
void startAccount()
// Offline: send what is waiting, keep your foods and combos on the phone, and the service worker (built app only).
startSync()
const refresh = () => refreshOfflineData(api.get)
onDataShown(refresh)
onSynced(refresh)
if (import.meta.env.PROD) registerServiceWorker()
