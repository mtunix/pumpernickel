// Writes that are still waiting in the queue, laid over the data the server (or the saved copy) answered, so the
// pages show what was changed offline: diary entries, day complete, eaten kcal, weigh-ins, waist, activities, sets.
// Pure functions: `data` is a copy and may be changed.
import { nutrientKeys, type DiaryDay, type DiaryEntry, type FoodNutrients, type Totals } from '../diary-types.ts'
import type { DayActivity, Energy, Weights } from '../nutrition-types.ts'
import type { Day, DayEntry } from '../types.ts'

export type PendingWrite = { method: string; url: string; body?: unknown; optimistic?: unknown }

export type OverlayContext = {
  realId: (id: number) => number // temporary → real id once known
  seen: (url: string) => unknown // the last raw answer of this session for a url (the energy overlay needs the diary)
}

type Body = Record<string, unknown>
const bodyOf = (write: PendingWrite) => (write.body ?? {}) as Body
const round1 = (value: number) => Math.round(value * 10) / 10

export function applyPending(url: string, data: unknown, writes: readonly PendingWrite[], context: OverlayContext): unknown {
  if (!writes.length || data === null || typeof data !== 'object') return data
  const [path, search = ''] = url.split('?')
  const params = new URLSearchParams(search)
  let match: RegExpMatchArray | null
  if ((match = path.match(/^\/api\/days\/([\d-]+)\/diary$/))) return diaryWithPending(data as DiaryDay, match[1], writes, context)
  if ((match = path.match(/^\/api\/energy\/([\d-]+)$/))) return energyWithPending(data as Energy, match[1], writes, context)
  if ((match = path.match(/^\/api\/days\/([\d-]+)$/))) return trainingWithPending(data as Day, match[1], writes)
  if (path === '/api/weights') return weightsWithPending(data as Weights, params.get('from') ?? '', params.get('to') ?? '', writes)
  if ((match = path.match(/^\/api\/waist\/([\d-]+)$/))) return waistWithPending(data as Waist, match[1], writes)
  if (path === '/api/waist') return waistListWithPending(data as WaistRow[], params.get('from') ?? '0000', params.get('to') ?? '9999', writes)
  return data
}

function totalsOf(entries: DiaryEntry[]): Totals {
  const totals = Object.fromEntries(nutrientKeys.map((key) => [key, 0])) as Totals
  for (const entry of entries) for (const key of nutrientKeys) totals[key] += entry.nutrients[key] ?? 0
  return Object.fromEntries(nutrientKeys.map((key) => [key, round1(totals[key])])) as Totals
}

const scaled = (nutrients: FoodNutrients, factor: number) =>
  Object.fromEntries(nutrientKeys.map((key) => [key, nutrients[key] === null ? null : nutrients[key]! * factor])) as FoodNutrients

/** An entry with the change of PUT /api/diary/:id applied, as the server does it. */
export function changedEntry(entry: DiaryEntry, body: Body): DiaryEntry {
  const changed = { ...entry, meal: (body.meal as DiaryEntry['meal']) ?? entry.meal }
  if (entry.quick) {
    if (typeof body.name === 'string') changed.name = body.name
    if (body.nutrients) changed.nutrients = { ...entry.nutrients, ...(body.nutrients as Partial<FoodNutrients>) }
    return changed
  }
  if (!entry.amount || (body.amount === undefined && body.portionName === undefined)) return changed
  let amount = Number(body.amount)
  let portionName: string | null = null
  let portionCount: number | null = null
  if (typeof body.portionName === 'string' && body.portionName) {
    const logged = entry.portionName ? { name: entry.portionName, amount: entry.amount / (entry.portionCount ?? 1) } : undefined
    const portion = entry.portions.find((p) => p.name === body.portionName) ?? (logged?.name === body.portionName ? logged : undefined)
    if (!portion) return changed
    portionName = portion.name
    portionCount = Number(body.portionCount ?? 1)
    amount = portion.amount * portionCount
  }
  if (!(amount > 0)) return changed
  return { ...changed, amount, portionName, portionCount, nutrients: scaled(entry.nutrients, amount / entry.amount) }
}

function diaryWithPending(day: DiaryDay, date: string, writes: readonly PendingWrite[], { realId }: OverlayContext): DiaryDay {
  const same = (a: number, b: number) => realId(a) === realId(b)
  const all = () => day.meals.flatMap((meal) => meal.entries)
  function add(entry: DiaryEntry | undefined) {
    if (!entry || all().some((e) => same(e.id, entry.id))) return // already on the server (sent while this loaded)
    day.meals.find((meal) => meal.key === entry.meal)?.entries.push(entry)
  }
  for (const write of writes) {
    const entryId = write.url.match(/^\/api\/diary\/(-?\d+)$/)?.[1]
    if (write.method === 'POST' && write.url === `/api/days/${date}/diary`) add(write.optimistic as DiaryEntry | undefined)
    else if (write.method === 'POST' && write.url === `/api/days/${date}/diary/combo`)
      for (const entry of (write.optimistic as { entries?: DiaryEntry[] } | undefined)?.entries ?? []) add(entry)
    else if (write.method === 'PUT' && write.url === `/api/days/${date}/status`) day.complete = bodyOf(write).complete === true
    else if (entryId) {
      const meal = day.meals.find((m) => m.entries.some((e) => same(e.id, Number(entryId))))
      if (!meal) continue
      const index = meal.entries.findIndex((e) => same(e.id, Number(entryId)))
      const [entry] = meal.entries.splice(index, 1)
      if (write.method === 'DELETE') continue
      const changed = changedEntry(entry, bodyOf(write))
      if (changed.meal === meal.key) meal.entries.splice(index, 0, changed)
      else day.meals.find((m) => m.key === changed.meal)?.entries.push(changed)
    }
  }
  for (const meal of day.meals) meal.totals = totalsOf(meal.entries)
  day.totals = totalsOf(all())
  return day
}

function energyWithPending(energy: Energy, date: string, writes: readonly PendingWrite[], context: OverlayContext): Energy {
  // Eaten: the difference the queued diary writes make to the day's entries as last loaded.
  const raw = context.seen(`/api/days/${date}/diary`) as DiaryDay | undefined
  if (raw && energy.ready) {
    const after = diaryWithPending(structuredClone(raw), date, writes, context)
    for (const key of Object.keys(energy.eaten) as (keyof typeof energy.eaten)[])
      energy.eaten[key] = round1(energy.eaten[key] + (after.totals[key] ?? 0) - (raw.totals[key] ?? 0))
    const kcal = after.totals.kcal - raw.totals.kcal
    energy.left -= kcal
    energy.week.eaten += kcal
    energy.week.left -= kcal
    const weekDay = energy.week.days.find((d) => d.date === date)
    if (weekDay) weekDay.eaten += kcal
  }

  function credit(kcal: number | null) {
    if (!energy.ready || !kcal) return
    const credited = kcal * energy.activityShare
    energy.activityKcal += kcal
    energy.creditedActivityKcal += credited
    energy.target += credited
    energy.left += credited
    energy.week.target += credited
    energy.week.left += credited
    const weekDay = energy.week.days.find((d) => d.date === date)
    if (weekDay?.target != null) weekDay.target += credited
  }

  for (const write of writes) {
    if (write.url === `/api/weights/${date}`) {
      const kg = write.method === 'PUT' ? Number(bodyOf(write).kg) : null
      energy.weight = energy.weight
        ? { ...energy.weight, weighIn: kg }
        : kg === null
          ? null
          : { kg, asOf: date, count: 1, fewDataPoints: true, weighIn: kg, changeKg: null, changePct: null }
    } else if (write.method === 'POST' && write.url === `/api/days/${date}/activities`) {
      const activity = write.optimistic as DayActivity | undefined
      if (!activity || energy.activities.some((a) => a.id !== null && context.realId(a.id) === context.realId(activity.id!))) continue
      const kg = energy.weight?.kg
      const kcal = activity.kcal ?? (kg === undefined ? null : Math.round(Math.max(0, activity.met - 1) * kg * (activity.minutes / 60)))
      energy.activities.push({ ...activity, kcal })
      credit(kcal)
    } else if (write.method === 'DELETE' && /^\/api\/activities\/-?\d+$/.test(write.url)) {
      const id = context.realId(Number(write.url.split('/').pop()))
      const index = energy.activities.findIndex((a) => a.source === 'manual' && a.id !== null && context.realId(a.id) === id)
      if (index < 0) continue
      credit(-(energy.activities[index].kcal ?? 0))
      energy.activities.splice(index, 1)
    }
  }
  return energy
}

function trainingWithPending(day: Day, date: string, writes: readonly PendingWrite[]): Day {
  const prefix = `/api/days/${date}/`
  for (const write of writes) {
    if (!write.url.startsWith(prefix)) continue
    const rest = write.url.slice(prefix.length)
    const body = bodyOf(write)
    if (rest === 'note' && write.method === 'PUT') {
      day.note = String(body.note ?? '')
      continue
    }
    const match = rest.match(/^exercises\/(\d+)(\/skip|\/sets\/(\d+))?$/)
    if (!match) continue
    const exerciseId = Number(match[1])
    const entry = day.entries.find((e) => e.exerciseId === exerciseId)
    if (match[2] === '/skip') {
      if (entry) entry.skipped = write.method === 'PUT'
    } else if (match[3]) {
      if (!entry || write.method !== 'PUT') continue
      const setNumber = Number(match[3])
      const detail = { setNumber, reps: (body.reps as number | null) ?? null, weightKg: (body.weightKg as number | null) ?? null }
      const others = entry.details.filter((d) => d.setNumber !== setNumber)
      const noted = detail.reps !== null || detail.weightKg !== null // as the server: nothing noted removes it
      entry.details = (noted ? [...others, detail] : others).sort((a, b) => a.setNumber - b.setNumber)
    } else if (write.method === 'PUT') {
      const setsDone = Number(body.setsDone)
      if (entry) {
        entry.setsDone = setsDone
        entry.details = entry.details.filter((d) => d.setNumber <= setsDone)
      } else {
        const name = (write.optimistic as { name?: string } | undefined)?.name ?? 'Extra'
        const extra: DayEntry = { exerciseId, name, sets: '', reps: '', notes: '', optional: false, setsDone, extra: true, skipped: false, details: [], previous: null }
        day.entries.push(extra)
      }
    } else if (entry?.extra) day.entries = day.entries.filter((e) => e !== entry)
    else if (entry) Object.assign(entry, { setsDone: 0, details: [] })
  }
  return day
}

function weightsWithPending(weights: Weights, from: string, to: string, writes: readonly PendingWrite[]): Weights {
  for (const write of writes) {
    const date = write.url.match(/^\/api\/weights\/([\d-]+)$/)?.[1]
    if (!date || date < from || date > to) continue
    weights.weighIns = weights.weighIns.filter((w) => w.date !== date)
    if (write.method === 'PUT') weights.weighIns.push({ date, kg: Number(bodyOf(write).kg) })
  }
  weights.weighIns.sort((a, b) => a.date.localeCompare(b.date))
  return weights
}

type WaistRow = { date: string; cm: number; neckCm: number | null; bodyFatPct: number | null }
type Measured = { date: string; cm: number }
// The body fat is the server's; offline it stays as it was loaded.
type Waist = { date: string; cm: number | null; neckCm: number | null; last: Measured | null; lastNeck: Measured | null; bodyFatPct: number | null }

const neckOf = (write: PendingWrite) => (typeof bodyOf(write).neckCm === 'number' ? (bodyOf(write).neckCm as number) : null)

function waistWithPending(waist: Waist, date: string, writes: readonly PendingWrite[]): Waist {
  for (const write of writes) {
    const on = write.url.match(/^\/api\/waist\/([\d-]+)$/)?.[1]
    if (!on || on > date) continue
    if (write.method === 'PUT') {
      const cm = Number(bodyOf(write).cm)
      const neckCm = neckOf(write)
      if (on === date) Object.assign(waist, { cm, neckCm })
      if (!waist.last || on >= waist.last.date) waist.last = { date: on, cm }
      if (neckCm !== null && (!waist.lastNeck || on >= waist.lastNeck.date)) waist.lastNeck = { date: on, cm: neckCm }
      else if (neckCm === null && waist.lastNeck?.date === on) waist.lastNeck = null
    } else {
      if (on === date) Object.assign(waist, { cm: null, neckCm: null })
      if (waist.last?.date === on) waist.last = null // the one before it isn't known offline
      if (waist.lastNeck?.date === on) waist.lastNeck = null
    }
  }
  return waist
}

function waistListWithPending(rows: WaistRow[], from: string, to: string, writes: readonly PendingWrite[]): WaistRow[] {
  for (const write of writes) {
    const date = write.url.match(/^\/api\/waist\/([\d-]+)$/)?.[1]
    if (!date || date < from || date > to) continue
    rows = rows.filter((row) => row.date !== date)
    if (write.method === 'PUT') rows.push({ date, cm: Number(bodyOf(write).cm), neckCm: neckOf(write), bodyFatPct: null })
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date))
}
