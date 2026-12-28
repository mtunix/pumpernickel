// What belongs to the request being answered, in a browser: there is no AsyncLocalStorage there, which MikroORM (the
// request's EntityManager, its transaction) and the locale of the answers (server/platform/async-context.ts) use. A
// plain variable does the same as long as one request is answered at a time: Turns sees to that, ContextStandIn is the
// variable. Both look for a global AsyncLocalStorage when they load, so node-globals.ts sets it before them.

const contexts = new Set<ContextStandIn<unknown>>()

/**
 * AsyncLocalStorage, as far as MikroORM and async-context.ts use it: the value of run is there until what it runs is
 * done, also over its awaits. Right only while nothing else runs in between (Turns), and while the code run doesn't
 * go two ways at once with a value for each (no Promise.all in the server's code: scripts/architecture.test.ts).
 */
export class ContextStandIn<T> {
  #value: T | undefined

  constructor() {
    contexts.add(this as ContextStandIn<unknown>)
  }

  getStore() {
    return this.#value
  }

  enterWith(value: T | undefined) {
    this.#value = value
  }

  run<R>(value: T, fn: (...args: unknown[]) => R, ...args: unknown[]): R {
    const before = this.#value
    this.#value = value
    const back = () => void (this.#value = before)
    let result: R
    try {
      result = fn(...args)
    } catch (error) {
      back()
      throw error
    }
    // (Not any thenable: a query of the ORM is one, and asking it for its end would run it.)
    if (result instanceof Promise) return result.finally(back) as R
    back()
    return result
  }
}

/** Runs one piece of work after the other, in the order they came. */
export class Turns {
  #last: Promise<void> = Promise.resolve()
  /** Ends the turn under way; none between two. */
  #end: (() => void) | undefined

  async #begin() {
    const before = this.#last
    let end!: () => void
    this.#last = new Promise((resolve) => (end = resolve))
    await before
    this.#end = end
  }

  #finish() {
    const end = this.#end
    this.#end = undefined
    end?.()
  }

  /** Runs work once everything before it is done; what follows waits until it is done, however it ends. */
  async run<T>(work: () => Promise<T>): Promise<T> {
    await this.#begin()
    try {
      return await work()
    } finally {
      this.#finish()
    }
  }

  /**
   * For what the work under way waits for outside the database (an answer from the network, which can take seconds):
   * the others have their turns meanwhile, then this work has one again, with its own request around it as before.
   * Never inside a transaction: the others would write into it.
   */
  async outside<T>(wait: () => Promise<T>): Promise<T> {
    if (!this.#end) return wait()
    const mine = [...contexts].map((context) => [context, context.getStore()] as const)
    for (const [context] of mine) context.enterWith(undefined)
    this.#finish()
    try {
      return await wait()
    } finally {
      await this.#begin()
      for (const [context, value] of mine) context.enterWith(value)
    }
  }
}
