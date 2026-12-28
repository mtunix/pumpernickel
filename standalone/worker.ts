// The worker's entry. The stand-ins for Node's globals come first, then everything that needs them, by an import() of
// its own; calls that come before it is ready wait (answerCalls).
import './node-globals.ts'
import { answerCalls, type Port } from './calls.ts'

answerCalls(self as unknown as Port, async (progress) => (await import('./serve.ts')).serve(progress))
