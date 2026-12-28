// For the tests of the skills through the routes: the library's exercises made the person's, sets logged of them and
// plan entries, each request as the client sends it and checked (requests.ts).
import type { Express } from 'express'
import { type Expected, type Method, send } from './requests.ts'

/** A request of one person's, answered 2xx unless a status is named. */
export type Call = (method: Method, path: string, body?: object, expected?: Expected) => Promise<{ body: unknown }>

/** The requests to app of the one person there is (AUTH=none). */
export const callsTo =
  (app: Express): Call =>
  (method, path, body, expected) =>
    send(app, method, path, body, expected)

/** Adds library exercises: the person's id of each, by library id. */
export async function addFromLibrary(call: Call, ...libraryIds: string[]) {
  await call('post', '/api/setup/starter', { exercises: libraryIds })
  const own = (await call('get', '/api/exercises')).body as { id: number; libraryId: string | null }[]
  return Object.fromEntries(libraryIds.map((libraryId) => [libraryId, own.find((exercise) => exercise.libraryId === libraryId)!.id]))
}

/** Logs an exercise's sets on a date, each of so many reps or seconds. */
export async function logSets(call: Call, date: string, exerciseId: number, amounts: number[]) {
  await call('put', `/api/days/${date}/exercises/${exerciseId}`, { setsDone: amounts.length })
  for (const [i, reps] of amounts.entries()) await call('put', `/api/days/${date}/exercises/${exerciseId}/sets/${i + 1}`, { reps })
}

/** Puts an exercise on a weekday of the plan of today (more: another plan, sets, reps, …). */
export const planOn = (call: Call, weekday: number, exerciseId: number, more: object = {}) =>
  call('post', '/api/plan', { weekday, exerciseId, sets: '3', reps: '9–15 s', notes: '', optional: false, ...more })
