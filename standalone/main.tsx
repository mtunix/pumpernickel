// The page's entry of the app without a server: the client as it is (client/main.tsx), its requests answered by a worker
// in the browser (worker.ts) in place of a server, this tab's or another's (tabs.ts).
import { createRoot } from 'react-dom/client'
import { watchInstallOffer } from '../client/common/install.ts'
import { activePerson } from '../client/common/person.ts'
import { setBackups } from '../client/data/backup.ts'
import { languageReady } from '../client/i18n/index.ts'
import { startTheme } from '../client/common/theme.ts'
import { setTransport } from '../client/offline/http.ts'
import { getStatus, setStatus } from '../client/offline/status.ts'
import { reloadNewest } from '../client/offline/updates.ts'
import type { Port, StartError } from './calls.ts'
import { Cover } from './Cover.tsx'
import { forgetBefore } from './forget-before.ts'
import { askToKeepData } from './keep-data.ts'
import { notLoaded, workerError } from './open.ts'
import { backupsOver } from './page-backups.ts'
import { rescueBackups } from './rescue.ts'
import { acrossTabs, type TabState } from './tabs.ts'
import { answeredBy } from './transport.ts'
import { keepingUnanswered, keysInNotes } from './unanswered.ts'

const listeners = new Set<() => void>()
const root = document.getElementById('root')!

const tabs = acrossTabs({
  build: __BUILD__,
  startWorker() {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    return {
      port: worker as unknown as Port,
      terminate: () => worker.terminate(),
      failed: (tell) => (worker.onerror = (event) => tell(workerError(event))),
    }
  },
  onState(state) {
    if (state.at === 'cannotStart') console.error('The app could not start:', state.error)
    root.inert = !['ready', 'starting'].includes(state.at) // (under a page of Cover.tsx nothing can be reached)
    for (const listener of listeners) listener()
  },
  onOwner() {
    void unanswered.sendLeft() // (of the tab that had the database before, if it is gone)
    minutely ??= setInterval(tidy, 60_000)
  },
})
const unanswered = keepingUnanswered((request) => tabs.call('request', request), {
  tell: ({ method, url, body }, why) => setStatus({ lost: [...getStatus().lost, { method, url, body, why }] }),
})
let minutely: ReturnType<typeof setInterval> | undefined
/**
 * In the tab that has the database, once a minute: sends what tabs closed meanwhile left, then has the old keys
 * forgotten, but none of a change that may still be sent.
 */
async function tidy() {
  if (tabs.state().at !== 'ready') return
  await unanswered.sendLeft()
  await tabs.call('forgetKeys', { except: keysInNotes() }).catch((error) => console.error('Old keys could not be forgotten:', error))
}

let asked = false
// (inOrder: the worker answers one request after the other, turns.ts.)
setTransport(
  answeredBy(async (request) => {
    const answer = await unanswered.ask(request)
    if (!asked && request.method !== 'GET' && answer.status < 400) {
      asked = true
      void askToKeepData().catch(() => {})
    }
    return answer
  }),
  { inOrder: true, onDevice: true },
)
setBackups(backupsOver(tabs.call))
forgetBefore()

window.addEventListener('pagehide', () => void tabs.leave())
window.addEventListener('pageshow', (event) => event.persisted && tabs.comeBack())
watchInstallOffer()

// The client's code, and its styles: until those are there, the page's own sign of the start stays (index.html), as
// Cover.tsx would be without any. The theme's colours come first, else both would be white for a moment.
startTheme()
let broken: TabState | undefined
const client = notLoaded(import('../client/main.tsx')).catch((error: StartError) => {
  broken = { at: 'cannotStart', problem: 'notLoaded', error }
  console.error('The app could not start:', error)
  for (const listener of listeners) listener()
})

const first = !activePerson() // (kept at the first answer, client/common/person.ts)
void Promise.all([languageReady(), import('../client/styles.css').catch(() => {})]).then(() =>
  createRoot(document.getElementById('start')!).render(
    <Cover
      state={() => broken ?? tabs.state()}
      subscribe={(listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }}
      first={first}
      onReload={() => void reloadNewest()}
      rescue={rescueBackups}
    />,
  ),
)

await client
