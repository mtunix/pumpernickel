// The page's entry of the app without a server: the client as it is (client/main.tsx), its requests answered by a worker
// in the browser (worker.ts) in place of a server.
import { createRoot } from 'react-dom/client'
import { setTransport } from '../client/offline/http.ts'
import { callsTo, type Port } from './calls.ts'
import { CannotStartPage } from './CannotStartPage.tsx'
import { answeredBy } from './transport.ts'
import { keepingUnanswered } from './unanswered.ts'

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
const calls = callsTo(worker as unknown as Port)
worker.onerror = (event) => calls.stop(new Error(event.message || 'The worker could not be loaded.'))
// (inOrder: the worker answers one request after the other, turns.ts.)
setTransport(answeredBy(keepingUnanswered((request) => calls.call('request', request))), { inOrder: true })

calls.started.catch((error) => {
  console.error('The app could not start:', error)
  document.getElementById('root')!.hidden = true
  createRoot(document.body.appendChild(document.createElement('div'))).render(<CannotStartPage problem={error.problem ?? 'other'} />)
})

await import('../client/main.tsx')
