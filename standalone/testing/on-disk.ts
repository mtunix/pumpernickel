// The app without a server on the browser's files in memory (fake-opfs.ts), as its worker starts it (serve.ts), for the
// tests in which writes fail or the browser is closed. Everything of the ORM comes by import(): node-globals.ts first.
import '../node-globals.ts'
import type { StandaloneOptions } from '../app.ts'
import { type FakeOpfs, loadBrowserSqlite } from './fake-opfs.ts'

export type Answers = {
  answer: (request: { method: string; url: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; body: string | null }>
}

/** Sends app a request as the client does (person: whose page it is) and answers with what it says. */
export async function ask(
  app: Answers,
  method: string,
  url: string,
  body?: unknown,
  { person, status = [200, 201, 204] }: { person?: string; status?: number[] } = {},
) {
  const headers = { 'content-type': 'application/json', 'accept-language': 'en-GB', ...(person && { 'x-pumpernickel-person': person }) }
  const answer = await app.answer({ method, url, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  expect(status, `${method} ${url}: ${answer.body}`).toContain(answer.status)
  return answer.body ? JSON.parse(answer.body) : undefined
}

/** work's answer, or an error after ms: for what could wait for ever. */
export const inTime = <T>(work: Promise<T>, what: string, ms = 3000) =>
  Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`no answer: ${what}`)), ms))])

type Options = { onReplaced?: () => void; damaged?: boolean; room?: () => Promise<number | undefined> }

/** Starts the app on the files in disk; stop lets go of them. */
export async function startOn(disk: FakeOpfs, options: Options = {}, app: Partial<StandaloneOptions> = {}) {
  disk.use()
  const { openDatabase } = await import('../database.ts')
  const { standaloneApp } = await import('../app.ts')
  const { backupCalls } = await import('../backup.ts')
  const { openInBrowser, wasmDialect } = await import('../wasm-sqlite.ts')
  const sqlite3 = await loadBrowserSqlite()
  const { pool, db } = await openInBrowser(sqlite3)
  const orm = await openDatabase(wasmDialect(sqlite3, db))
  const running = standaloneApp(orm, { version: 'test', log: () => {}, ...app })
  const stop = () =>
    running.close(async () => {
      await orm.close()
      pool.pauseVfs()
    })
  return { app: running, calls: backupCalls(sqlite3, db, running.between, options), db, pool, orm, stop }
}
