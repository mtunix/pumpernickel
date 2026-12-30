// What the journeys share: the people, the days they log on, and the server's log.
import { expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const dataDir = process.env.E2E_DATA_DIR!

/** The admin the first run sets up; every journey but the accounts one is theirs (admin.json). */
export const admin = { username: 'anna', displayName: 'Anna', password: 'rye bread every morning' }
/** The browser signed in as the admin, saved by the first run. */
export const adminState = join(dataDir, 'admin.json')

/** The admin's setup link, from the server's log (server.ts writes it there). */
export async function setupLink() {
  let link: string | undefined
  await expect
    .poll(() => {
      link = readFileSync(join(dataDir, 'server.log'), 'utf8').match(/Setup: open (\S+)/)?.[1]
      return link
    })
    .toBeTruthy()
  return link!
}

/** A date as YYYY-MM-DD, in the time zone the browser and the server run in (playwright.config.ts). */
const iso = (date: Date) => date.toLocaleDateString('sv-SE', { timeZone: process.env.E2E_TZ })

/**
 * Today, or `days` from it (negative: before), as the app's ?date= takes it. Today is the run's zone's; the days are
 * counted in UTC, where noon stays on its date (read in the run's zone, which is UTC+12 for a run started in the hour
 * after midnight UTC, noon UTC is already the next day's midnight).
 */
export function day(days = 0) {
  const date = new Date(`${iso(new Date())}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** The weekday of this week (Monday first, the app's week), as YYYY-MM-DD: 0 Monday, 1 Tuesday, … */
export function thisWeeks(weekday: number) {
  const today = new Date(`${day()}T12:00:00Z`)
  const monday = (today.getUTCDay() + 6) % 7
  return day(weekday - monday)
}

/** A date as the app writes it in English (UK), as a regular expression's text: "Mon 28 Dec", in Safari "Mon, 28 Dec". */
export const shortDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).replace(/,? /, ',? ')

/** Signs in on the sign-in page with a username and password. */
export async function signIn(page: Page, who: { username: string; password: string }) {
  await page.getByLabel('Username').fill(who.username)
  await page.getByLabel('Password', { exact: true }).fill(who.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

/**
 * Does `act` and waits until the server has answered the change it makes (`method` to a path `path` matches): for
 * what the page saves without showing when (a field saved when left), before a reload reads it back.
 */
export async function saving(page: Page, method: string, path: RegExp, act: () => Promise<void>) {
  const answered = page.waitForResponse((response) => response.request().method() === method && path.test(new URL(response.url()).pathname))
  await act()
  expect((await answered).ok()).toBe(true)
}
