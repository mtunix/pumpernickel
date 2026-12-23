// Text as the databases compare it, for the server (also as server/platform/orm-types.ts) and the client alike.

/**
 * Text in the order both databases sort it: SQLite's BINARY and Postgres's COLLATE "C" (server/platform/orm.ts)
 * compare the UTF-8 bytes, which is the order of the code points. JavaScript's < compares UTF-16 units, which differs
 * for characters beyond U+FFFF; so TypeScript that sorts or compares what SQL did uses this.
 */
export function compareText(a: string, b: string) {
  const left = a[Symbol.iterator]()
  const right = b[Symbol.iterator]()
  for (;;) {
    const x = left.next()
    const y = right.next()
    if (x.done || y.done) return x.done && y.done ? 0 : x.done ? -1 : 1
    const difference = x.value.codePointAt(0)! - y.value.codePointAt(0)!
    if (difference) return difference < 0 ? -1 : 1
  }
}
