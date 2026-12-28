// Made-up data for a made-up person, Anna, on a fresh instance of the built app, shared by the README's screenshots
// (screenshots.ts) and a throwaway instance to look at (dev-instance.ts --seed; docs/reference/develop.md, "Develop").
// seedDemoData signs her in and walks the first run (English (UK), metric, a profile, the Full body starter plan), then
// adds six weeks through the API: weigh-ins, the plan's sets with a step up each week, four weeks of meals of her own
// foods, creatine and vitamin D. The same numbers every run: only today's date moves them. Never anyone's real data.
import type { APIRequestContext, Page } from '@playwright/test'

/** The instance's admin (ADMIN_USERNAME, ADMIN_PASSWORD), whom the data is for. */
export const demoPerson = { username: 'anna', password: 'rye bread every morning' }
/** The time zone the server and the browser run in, so "today" is one day for both. */
export const demoTimezone = 'Europe/Berlin'

/** A date as YYYY-MM-DD, `days` from today (negative: before), in the demo's time zone. */
function day(days = 0) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: demoTimezone })
  const date = new Date(`${today}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** The same numbers every run: a small linear congruential generator, from the seed 7. */
function numbers() {
  let seed = 7
  return () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
}

/** Signs in and walks the first run: English (UK), metric, a profile, the Full body starter plan. */
async function setUp(page: Page) {
  await page.goto('/')
  await page.getByLabel('Username').fill(demoPerson.username)
  await page.getByLabel('Password', { exact: true }).fill(demoPerson.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('radio', { name: 'English (UK)' }).click()
  await page.getByRole('button', { name: 'Get started' }).click()
  await page.getByRole('radio', { name: /^Metric/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('radio', { name: 'Female' }).click()
  await page.getByLabel('Birth date').fill('1990-05-14')
  await page.getByLabel('Height (cm)').fill('168')
  await page.getByLabel('Weight today (kg)').fill('66.2')
  await page.getByRole('radio', { name: /^On your feet a fair bit/ }).click()
  await page.getByRole('radio', { name: /^Lose/ }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('region', { name: 'Your target' }).waitFor()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('radio', { name: /^Full body/ }).click()
  await page.getByRole('button', { name: 'Next: your days' }).click()
  await page.getByRole('button', { name: 'Use this plan' }).click()
  await page.getByText(/^Full body: \d+ exercises/).waitFor()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Log your first meal' }).click()
  await page.getByRole('heading', { name: 'Today', level: 1 }).waitFor()
}

async function call(api: APIRequestContext, method: 'get' | 'post' | 'put', url: string, data?: unknown) {
  const response = await api[method](url, data === undefined ? {} : { data })
  if (!response.ok()) throw new Error(`${method.toUpperCase()} ${url}: ${response.status()} ${await response.text()}`)
  return response.status() === 204 ? undefined : response.json()
}

/** Six weeks of weigh-ins, from 68.4 kg down to today's 66.2 kg, a little up and down from day to day. */
async function weighIns(api: APIRequestContext, random: () => number) {
  for (let back = 42; back >= 1; back--) {
    const kg = 66.2 + (2.2 * back) / 42 + (random() - 0.5) * 0.8
    await call(api, 'put', `/api/weights/${day(-back)}`, { kg: Math.round(kg * 10) / 10 })
  }
}

/** Starting weights of the starter plan's exercises; each week adds a step. Others are logged without details. */
const startKg: Record<string, [kg: number, step: number]> = {
  'Back squat': [50, 2.5],
  'Bench press': [35, 1.25],
  'Barbell row': [35, 1.25],
  'Lateral raise': [6, 0.5],
  'Romanian deadlift': [45, 2.5],
  'Overhead press': [22.5, 1.25],
  'Lat pulldown': [35, 2.5],
  'Walking lunge': [8, 1],
  'Biceps curl': [8, 0.5],
  'Leg press': [80, 5],
  'Incline dumbbell press': [14, 1],
  'Seated cable row': [35, 2.5],
  'Leg curl': [30, 2.5],
  'Triceps pushdown': [15, 1.25],
  'Standing calf raise': [40, 2.5],
}

/** The plan's days of the last six weeks, all sets done; on the last one, the first two exercises so far. */
async function training(api: APIRequestContext, random: () => number) {
  const days: string[] = []
  for (let back = 42; back >= 0; back--) {
    const date = day(-back)
    const { entries } = await call(api, 'get', `/api/days/${date}`)
    if (entries.length) days.push(date)
  }
  for (const [n, date] of days.entries()) {
    const { entries } = await call(api, 'get', `/api/days/${date}`)
    const last = n === days.length - 1
    const week = Math.floor(n / 3)
    for (const [i, entry] of entries.entries()) {
      if (last && i >= 2) break
      const sets = Number(String(entry.sets).match(/\d+/)?.[0] ?? 3)
      const reps = Number(String(entry.reps).match(/\d+/)?.[0] ?? 8)
      await call(api, 'put', `/api/days/${date}/exercises/${entry.exerciseId}`, { setsDone: sets })
      const known = startKg[entry.name]
      if (!known) continue
      const weightKg = known[0] + known[1] * week
      for (let set = 1; set <= sets; set++)
        await call(api, 'put', `/api/days/${date}/exercises/${entry.exerciseId}/sets/${set}`, {
          reps: set === sets && random() < 0.4 ? reps - 1 : reps,
          weightKg,
        })
    }
    if (!last) await call(api, 'put', `/api/days/${date}/efforts/0`, { rpe: 6 + Math.floor(random() * 3) })
  }
  return days.at(-1)!
}

type Food = { name: string; kcal: number; protein: number; carbs: number; fat: number }
const foods: Food[] = [
  { name: 'Rye bread', kcal: 210, protein: 6.5, carbs: 39, fat: 1.5 },
  { name: 'Skyr', kcal: 63, protein: 11, carbs: 4, fat: 0.2 },
  { name: 'Rolled oats', kcal: 370, protein: 13.5, carbs: 58.7, fat: 7 },
  { name: 'Banana', kcal: 93, protein: 1.2, carbs: 20, fat: 0.2 },
  { name: 'Chicken breast', kcal: 110, protein: 23, carbs: 0, fat: 1.5 },
  { name: 'Basmati rice, cooked', kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 },
  { name: 'Broccoli', kcal: 35, protein: 3, carbs: 4, fat: 0.4 },
  { name: 'Gouda', kcal: 356, protein: 25, carbs: 0, fat: 28 },
  { name: 'Apple', kcal: 54, protein: 0.3, carbs: 12, fat: 0.2 },
  { name: 'Lentil soup', kcal: 80, protein: 5, carbs: 11, fat: 1.5 },
  { name: 'Almonds', kcal: 600, protein: 21, carbs: 6, fat: 52 },
]

/** What a day's meals are made of: a food and grams. */
const menu: Record<string, [string, number][]> = {
  breakfast: [
    ['Rolled oats', 60],
    ['Skyr', 250],
    ['Banana', 120],
  ],
  lunch: [
    ['Lentil soup', 400],
    ['Rye bread', 80],
  ],
  dinner: [
    ['Chicken breast', 220],
    ['Basmati rice, cooked', 220],
    ['Broccoli', 200],
  ],
  snacks: [
    ['Apple', 150],
    ['Almonds', 25],
  ],
}

/** Four weeks of meals, the days before today marked complete; today, breakfast, lunch and a snack so far. */
async function meals(api: APIRequestContext, random: () => number) {
  const ids = new Map<string, number>()
  for (const food of foods) {
    const { name, ...nutrients } = food
    ids.set(name, (await call(api, 'post', '/api/your-foods', { name, unit: 'g', nutrients })).foodId)
  }
  for (let back = 28; back >= 0; back--) {
    const date = day(-back)
    for (const [meal, items] of Object.entries(menu)) {
      if (back === 0 && meal === 'dinner') continue
      for (const [name, grams] of items) {
        if (back === 0 && meal === 'snacks' && name === 'Almonds') continue
        const amount = Math.round(grams * (0.85 + random() * 0.3))
        await call(api, 'post', `/api/days/${date}/diary`, { meal, foodId: ids.get(name), amount })
      }
    }
    if (back > 0) await call(api, 'put', `/api/days/${date}/status`, { complete: true })
  }
}

/** Creatine and vitamin D, taken every day so far; today, the creatine. */
async function supplements(api: APIRequestContext, random: () => number) {
  const creatine = await call(api, 'post', '/api/supplements', { name: 'Creatine', dose: 5, unit: 'g', waterKg: 1 })
  const vitaminD = await call(api, 'post', '/api/supplements', { name: 'Vitamin D', dose: 1000, unit: 'IU' })
  for (let back = 28; back >= 0; back--) {
    await call(api, 'put', `/api/supplements/${creatine.id}/intake/${day(-back)}`, {})
    if (back > 0 && random() < 0.85) await call(api, 'put', `/api/supplements/${vitaminD.id}/intake/${day(-back)}`, {})
  }
}

/**
 * Signs `page` (whose context has the instance as its baseURL) in as the demo person on a fresh instance, walks the
 * first run and adds the made-up data; the page stays signed in. Gives the training day it ends on: the plan's last
 * day up to today, two of its exercises done so far.
 */
export async function seedDemoData(page: Page) {
  await setUp(page)
  const api = page.context().request
  const random = numbers()
  await weighIns(api, random)
  const trainingDay = await training(api, random)
  await meals(api, random)
  await supplements(api, random)
  return { trainingDay }
}
