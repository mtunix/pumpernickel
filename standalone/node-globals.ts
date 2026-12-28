// The three globals of Node's that the ORM looks for, for the worker. The boot file (worker.ts) loads this before
// anything else: MikroORM decides when it loads how it keeps the request's EntityManager.
import { ContextStandIn } from './turns.ts'

/** Nothing here is a Buffer: the tables have no column of bytes. */
class NoBuffer extends Uint8Array {
  static isBuffer = () => false
}

const globals = globalThis as Record<string, unknown>
globals.AsyncLocalStorage = ContextStandIn // one request at a time (turns.ts)
globals.Buffer ??= NoBuffer
globals.process ??= { env: {} } // (settings of the ORM by the environment: none)
