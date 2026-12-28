// What belongs to the request being answered, wherever its code is (AsyncLocalStorage), found as MikroORM finds its own
// for the request's EntityManager: the global one where there is one (what runs without Node sets it before it loads
// this), else Node's.
type AsyncContext<T> = { getStore(): T | undefined; run<R>(value: T, fn: () => R): R }

export function asyncContext<T>(): AsyncContext<T> {
  const { AsyncLocalStorage } = globalThis as { AsyncLocalStorage?: new () => AsyncContext<T> }
  return AsyncLocalStorage ? new AsyncLocalStorage() : new (process.getBuiltinModule('node:async_hooks').AsyncLocalStorage)<T>()
}
