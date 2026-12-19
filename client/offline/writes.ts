// The changes that can wait for a connection, each defined once: how it is recognised, what the status bar calls it,
// and what it changes in the answers the pages read until the server has it. queue.ts keeps and sends them
// (isQueueable, labelOf); common/api.ts lays the waiting ones over every answer it reads (applyPending). Where the
// server has the rule (activity kcal, rounding, which set details are kept, From training, the diary's changes and
// totals), its own function is used here.
import { fromTraining, manualCodes, plannedTraining } from '../../shared/activities/from-training.ts'
import { changedEntry as changeOf, InputError, snapshot, totals } from '../../shared/diary/rules.ts'
import { activityKcal, roundEaten } from '../../shared/energy.ts'
import { round } from '../../shared/food-data/item.ts'
import { detailsWithin, withSetDetail } from '../../shared/training/rules.ts'
import type { DiaryDay, DiaryEntry } from '../diary/diary-types.ts'
import { getT, type Messages } from '../i18n/index.ts'
import type { DayActivity, Energy, Weights } from '../energy/nutrition-types.ts'
import type { SupplementDay } from '../supplements/supplement-types.ts'
import type { Day, DayEntry } from '../training/types.ts'

export type Method = 'POST' | 'PUT' | 'DELETE'

/** A write still waiting in the queue (queue.ts keeps more about it). */
export type PendingWrite = { method: string; url: string; body?: unknown; optimistic?: unknown }

export type OverlayContext = {
  realId: (id: number) => number // temporary → real id once known
  seen: (url: string) => unknown // the last raw answer of this session for a url (the energy needs the day's diary)
}

type Body = Record<string, unknown>
/** A waiting write as its definition sees it: the parts of its url by name. */
type Write = { method: string; params: Record<string, string>; body: Body; optimistic: unknown }
type Range = { from: string; to: string }

type WaistRow = { date: string; cm: number; neckCm: number | null; bodyFatPct: number | null }
type Measured = { date: string; cm: number }
// The body fat is the server's; offline it stays as it was loaded.
type Waist = { date: string; cm: number | null; neckCm: number | null; last: Measured | null; lastNeck: Measured | null; bodyFatPct: number | null }

/** What a write changes in each answer it shows in. Each gets a copy it may change, and the answer's date or range. */
type Effects = {
  diary?: (day: DiaryDay, write: Write, date: string, context: OverlayContext) => void // GET /api/days/:date/diary
  training?: (day: Day, write: Write, date: string) => void // GET /api/days/:date
  energy?: (energy: Energy, write: Write, date: string, context: OverlayContext) => void // GET /api/energy/:date (eaten: from the diary)
  weights?: (weights: Weights, write: Write, range: Range) => void // GET /api/weights?from&to
  waist?: (waist: Waist, write: Write, date: string) => void // GET /api/waist/:date
  waistList?: (rows: WaistRow[], write: Write, range: Range) => WaistRow[] // GET /api/waist?from&to
  supplements?: (day: SupplementDay, write: Write, date: string) => void // GET /api/supplements/day/:date
}

/** label: its name in the status bar (i18n offline.writes), looked up when shown. */
type Definition = { label: Exclude<keyof Messages['offline']['writes'], 'quoted' | 'extra'>; methods: Method[]; path: RegExp; effects: Effects }

const at = (pattern: string) =>
  new RegExp(
    `^/api/${pattern}$`
      .replace(':date', '(?<date>[\\d-]+)')
      .replace(':id', '(?<id>-?\\d+)')
      .replace(':exerciseId', '(?<exerciseId>\\d+)')
      .replace(':setNumber', '(?<setNumber>\\d+)')
      .replace(':code', '(?<code>[^/]+)'),
  )

const definitions: Definition[] = [
  {
    label: 'logFood',
    methods: ['POST'],
    path: at('days/:date/diary'),
    effects: { diary: (day, write, date, context) => write.params.date === date && addEntry(day, write.optimistic as DiaryEntry, context) },
  },
  {
    label: 'logCombo',
    methods: ['POST'],
    path: at('days/:date/diary/combo'),
    effects: {
      diary(day, write, date, context) {
        if (write.params.date !== date) return
        for (const entry of (write.optimistic as { entries?: DiaryEntry[] } | undefined)?.entries ?? []) addEntry(day, entry, context)
      },
    },
  },
  {
    label: 'changeEntry',
    methods: ['PUT'],
    path: at('diary/:id'),
    effects: { diary: (day, write, _date, context) => replaceEntry(day, Number(write.params.id), context, (entry) => changedEntry(entry, write.body)) },
  },
  {
    label: 'deleteEntry',
    methods: ['DELETE'],
    path: at('diary/:id'),
    effects: { diary: (day, write, _date, context) => replaceEntry(day, Number(write.params.id), context, () => undefined) },
  },
  {
    label: 'dayComplete',
    methods: ['PUT'],
    path: at('days/:date/status'),
    effects: { diary: (day, write, date) => write.params.date === date && (day.complete = write.body.complete === true) },
  },
  {
    label: 'weighIn',
    methods: ['PUT', 'DELETE'],
    path: at('weights/:date'),
    effects: {
      weights(weights, write, { from, to }) {
        const { date } = write.params
        if (date < from || date > to) return
        weights.weighIns = weights.weighIns.filter((w) => w.date !== date)
        if (write.method === 'PUT') weights.weighIns.push({ date, kg: Number(write.body.kg) })
        weights.weighIns.sort((a, b) => a.date.localeCompare(b.date))
      },
      // The weigh-in of the day; the 7-day average needs the server.
      energy(energy, write, date) {
        if (write.params.date !== date) return
        const kg = write.method === 'PUT' ? Number(write.body.kg) : null
        if (energy.weight) energy.weight = { ...energy.weight, weighIn: kg }
        else if (kg !== null) energy.weight = { kg, asOf: date, count: 1, fewDataPoints: true, weighIn: kg, changeKg: null, changePct: null, water: null }
      },
    },
  },
  {
    // The tick (or the amount) on the day; creatine's stores and water need the server.
    label: 'supplement',
    methods: ['PUT', 'DELETE'],
    path: at('supplements/:id/intake/:date'),
    effects: {
      supplements(day, write, date) {
        if (write.params.date !== date) return
        const item = day.items.find((i) => i.id === Number(write.params.id))
        if (!item) return
        item.amount = write.method === 'DELETE' ? null : typeof write.body.amount === 'number' ? write.body.amount : item.dose
      },
    },
  },
  {
    label: 'waist',
    methods: ['PUT', 'DELETE'],
    path: at('waist/:date'),
    effects: {
      waist(waist, write, date) {
        const on = write.params.date
        if (on > date) return
        if (write.method === 'PUT') {
          const cm = Number(write.body.cm)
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
      },
      waistList(rows, write, { from, to }) {
        const { date } = write.params
        if (date < from || date > to) return rows
        rows = rows.filter((row) => row.date !== date)
        if (write.method === 'PUT') rows.push({ date, cm: Number(write.body.cm), neckCm: neckOf(write), bodyFatPct: null })
        return rows.sort((a, b) => a.date.localeCompare(b.date))
      },
    },
  },
  {
    label: 'addActivity',
    methods: ['POST'],
    path: at('days/:date/activities'),
    effects: {
      energy(energy, write, date, { realId }) {
        const activity = write.optimistic as DayActivity | undefined
        if (write.params.date !== date || !activity) return
        if (energy.activities.some((a) => a.id !== null && realId(a.id) === realId(activity.id!))) return // already on the server
        const kg = energy.weight?.kg
        const kcal = activity.kcal ?? (kg === undefined ? null : Math.round(activityKcal(activity.met, kg, activity.minutes)))
        energy.activities.push({ ...activity, kcal })
      },
    },
  },
  {
    label: 'deleteActivity',
    methods: ['DELETE'],
    path: at('activities/:id'),
    effects: {
      energy(energy, write, _date, { realId }) {
        const id = realId(Number(write.params.id))
        energy.activities = energy.activities.filter((a) => !(a.source === 'manual' && a.id !== null && realId(a.id) === id))
      },
    },
  },
  {
    label: 'trainingMinutes',
    methods: ['PUT', 'DELETE'],
    path: at('days/:date/training-minutes/:code'),
    effects: {
      energy(energy, write, date) {
        if (write.params.date !== date || !energy.training) return
        const { code } = write.params
        const overrides = energy.training.overrides.filter((o) => o.code !== code)
        if (write.method === 'PUT') overrides.push({ code, minutes: Number(write.body.minutes) })
        energy.training.overrides = overrides
      },
    },
  },
  {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: at('days/:date/exercises/:exerciseId'),
    effects: {
      training(day, write, date) {
        if (write.params.date !== date) return
        const exerciseId = Number(write.params.exerciseId)
        const entry = day.entries.find((e) => e.exerciseId === exerciseId)
        if (write.method === 'PUT') {
          const setsDone = Number(write.body.setsDone)
          if (entry) Object.assign(entry, { setsDone, details: detailsWithin(entry.details, setsDone) })
          else {
            const name = (write.optimistic as { name?: string } | undefined)?.name ?? getT().offline.writes.extra
            const extra: DayEntry = {
              exerciseId,
              name,
              sets: '',
              reps: '',
              notes: '',
              optional: false,
              setsDone,
              extra: true,
              skipped: false,
              details: [],
              previous: null,
            }
            day.entries.push(extra)
          }
        } else if (entry?.extra) day.entries = day.entries.filter((e) => e !== entry)
        else if (entry) Object.assign(entry, { setsDone: 0, details: [] })
      },
      energy(energy, write, date) {
        const source = write.params.date === date && energy.training?.sources.find((s) => s.exerciseId === Number(write.params.exerciseId))
        if (source) source.setsDone = write.method === 'PUT' ? Number(write.body.setsDone) : 0
      },
    },
  },
  {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: at('days/:date/exercises/:exerciseId/skip'),
    effects: {
      training(day, write, date) {
        const entry = write.params.date === date && day.entries.find((e) => e.exerciseId === Number(write.params.exerciseId))
        if (entry) entry.skipped = write.method === 'PUT'
      },
      energy(energy, write, date) {
        const source = write.params.date === date && energy.training?.sources.find((s) => s.exerciseId === Number(write.params.exerciseId))
        if (source) source.skipped = write.method === 'PUT'
      },
    },
  },
  {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: at('days/:date/exercises/:exerciseId/sets/:setNumber'),
    effects: {
      training(day, write, date) {
        const entry = write.params.date === date && day.entries.find((e) => e.exerciseId === Number(write.params.exerciseId))
        if (!entry || write.method !== 'PUT') return
        const reps = (write.body.reps as number | null | undefined) ?? null
        const weightKg = (write.body.weightKg as number | null | undefined) ?? null
        const easierReps = (write.body.easierReps as number | null | undefined) ?? null
        const timedReps = (write.body.timedReps as number | null | undefined) ?? null
        const detail = { setNumber: Number(write.params.setNumber), reps, weightKg, easierReps, timedReps }
        entry.details = withSetDetail(entry.details, entry.setsDone, detail)
      },
    },
  },
  {
    label: 'setting',
    methods: ['PUT'],
    path: at('days/:date/exercises/:exerciseId/setting'),
    effects: {
      // A new value applies from date on; taking a change back shows the one before once the server has it.
      training(day, write, date) {
        const entry = day.entries.find((e) => e.exerciseId === Number(write.params.exerciseId))
        const value = write.body.value
        if (!entry || typeof value !== 'number') return
        if (write.params.date === date) entry.setting = { value, since: date }
        else if (write.params.date < date && (!entry.setting || entry.setting.since <= write.params.date)) entry.setting = { value, since: write.params.date }
        // what it was before: the sessions logged before the first value count at it
        const before = write.body.before
        if (typeof before === 'number' && entry.previous && entry.previous.setting == null && entry.previous.date < write.params.date)
          entry.previous.setting = before
      },
    },
  },
  {
    label: 'dayNote',
    methods: ['PUT'],
    path: at('days/:date/note'),
    effects: { training: (day, write, date) => write.params.date === date && (day.note = String(write.body.note ?? '')) },
  },
  {
    label: 'effort',
    methods: ['PUT', 'DELETE'],
    path: at('days/:date/efforts/:exerciseId'),
    effects: {
      training(day, write, date) {
        if (write.params.date !== date) return
        const exerciseId = Number(write.params.exerciseId)
        const others = (day.efforts ?? []).filter((effort) => effort.exerciseId !== exerciseId)
        day.efforts = write.method === 'PUT' ? [...others, { exerciseId, rpe: Number(write.body.rpe) }].sort((a, b) => a.exerciseId - b.exerciseId) : others
      },
    },
  },
]

function parse(write: PendingWrite): (Write & { definition: Definition }) | undefined {
  for (const definition of definitions) {
    if (!definition.methods.includes(write.method as Method)) continue
    const match = write.url.match(definition.path)
    if (match) return { definition, method: write.method, params: { ...match.groups }, body: (write.body ?? {}) as Body, optimistic: write.optimistic }
  }
  return undefined
}

/** True for the writes that can wait for a connection; everything else needs the network. */
export const isQueueable = (method: string, url: string) => parse({ method, url }) !== undefined

/** What the status bar calls a waiting write, in the language now: "Log food · “Skyr” · 2026-11-10". */
export function labelOf(method: string, url: string, optimistic: unknown) {
  const t = getT().offline.writes
  const name = (optimistic as { name?: unknown } | undefined)?.name
  const date = url.match(/\d{4}-\d{2}-\d{2}/)?.[0]
  const label = parse({ method, url })?.definition.label
  return [label && t[label], typeof name === 'string' ? t.quoted(name) : null, date].filter(Boolean).join(' · ')
}

/** Runs the effect of one kind of every waiting write that has one, oldest first. */
function each<K extends keyof Effects>(writes: readonly PendingWrite[], kind: K, run: (effect: NonNullable<Effects[K]>, write: Write) => void) {
  for (const pending of writes) {
    const write = parse(pending)
    const effect = write?.definition.effects[kind]
    if (write && effect) run(effect as NonNullable<Effects[K]>, write)
  }
}

/** The answer of a GET with the waiting writes laid over it. `data` is a copy and may be changed. */
export function applyPending(url: string, data: unknown, writes: readonly PendingWrite[], context: OverlayContext): unknown {
  if (!writes.length || data === null || typeof data !== 'object') return data
  const [path, search = ''] = url.split('?')
  const params = new URLSearchParams(search)
  let match: RegExpMatchArray | null
  if ((match = path.match(/^\/api\/days\/([\d-]+)\/diary$/))) return diaryWithPending(data as DiaryDay, match[1], writes, context)
  if ((match = path.match(/^\/api\/energy\/([\d-]+)$/))) return energyWithPending(data as Energy, match[1], writes, context)
  if ((match = path.match(/^\/api\/days\/([\d-]+)$/))) {
    const day = data as Day
    each(writes, 'training', (effect, write) => effect(day, write, match![1]))
    return day
  }
  if (path === '/api/weights') {
    const range = { from: params.get('from') ?? '', to: params.get('to') ?? '' }
    each(writes, 'weights', (effect, write) => effect(data as Weights, write, range))
    return data
  }
  if ((match = path.match(/^\/api\/supplements\/day\/([\d-]+)$/))) {
    each(writes, 'supplements', (effect, write) => effect(data as SupplementDay, write, match![1]))
    return data
  }
  if ((match = path.match(/^\/api\/waist\/([\d-]+)$/))) {
    each(writes, 'waist', (effect, write) => effect(data as Waist, write, match![1]))
    return data
  }
  if (path === '/api/waist') {
    const range = { from: params.get('from') ?? '0000', to: params.get('to') ?? '9999' }
    let rows = data as WaistRow[]
    each(writes, 'waistList', (effect, write) => (rows = effect(rows, write, range)))
    return rows
  }
  return data
}

// Diary

/** The entry as PUT /api/diary/:id answers it (shared/diary/rules.ts, from what the API sent); unchanged when the server would refuse the change. */
function changedEntry(entry: DiaryEntry, body: Body): DiaryEntry {
  try {
    const changed = changeOf(entry, body)
    const amount = changed.amount === null ? null : round(changed.amount)
    return { ...entry, ...changed, meal: (body.meal as DiaryEntry['meal']) ?? entry.meal, amount, nutrients: snapshot(changed.nutrients) }
  } catch (error) {
    if (error instanceof InputError) return entry
    throw error
  }
}

const allEntries = (day: DiaryDay) => day.meals.flatMap((meal) => meal.entries)

function addEntry(day: DiaryDay, entry: DiaryEntry | undefined, { realId }: OverlayContext) {
  if (!entry || allEntries(day).some((e) => realId(e.id) === realId(entry.id))) return // already on the server (sent while this loaded)
  day.meals.find((meal) => meal.key === entry.meal)?.entries.push(entry)
}

/** Replaces the entry with what change makes of it (undefined deletes it); a changed meal moves it to the end of that meal. */
function replaceEntry(day: DiaryDay, id: number, { realId }: OverlayContext, change: (entry: DiaryEntry) => DiaryEntry | undefined) {
  const same = (e: DiaryEntry) => realId(e.id) === realId(id)
  const meal = day.meals.find((m) => m.entries.some(same))
  if (!meal) return
  const index = meal.entries.findIndex(same)
  const [entry] = meal.entries.splice(index, 1)
  const changed = change(entry)
  if (!changed) return
  if (changed.meal === meal.key) meal.entries.splice(index, 0, changed)
  else day.meals.find((m) => m.key === changed.meal)?.entries.push(changed)
}

function diaryWithPending(day: DiaryDay, date: string, writes: readonly PendingWrite[], context: OverlayContext): DiaryDay {
  each(writes, 'diary', (effect, write) => effect(day, write, date, context))
  for (const meal of day.meals) meal.totals = totals(meal.entries)
  day.totals = totals(allEntries(day))
  return day
}

// Energy

const kcalOf = (activities: { kcal: number | null }[]) => activities.reduce((sum, activity) => sum + (activity.kcal ?? 0), 0)

/**
 * The energy with the waiting writes: eaten from the day's diary as last loaded (the difference the waiting diary
 * writes make to it), activities, From training and Planned as the server works them out, then target, left and the
 * week moved by what changed. The target's base and deficit, and the 7-day weight, stay the server's.
 */
function energyWithPending(energy: Energy, date: string, writes: readonly PendingWrite[], context: OverlayContext): Energy {
  const activitiesBefore = kcalOf(energy.activities)
  const plannedBefore = kcalOf(energy.planned ?? [])
  const trainingBefore = JSON.stringify(energy.training)
  const manualBefore = manualCodes(energy.activities).join()
  each(writes, 'energy', (effect, write) => effect(energy, write, date, context))
  const rounded = <T extends { kcal: number | null }>(a: T) => ({ ...a, kcal: a.kcal === null ? null : Math.round(a.kcal) })
  const trainingChanged = energy.training && JSON.stringify(energy.training) !== trainingBefore
  if (trainingChanged) {
    const training = fromTraining(energy.training!, energy.weight?.kg).map(rounded)
    energy.activities = [...training, ...energy.activities.filter((a) => a.source === 'manual')]
  }
  // A copy of an older version has no Planned: it stays without. An activity logged (or removed) changes it too.
  if (energy.planned && energy.training && (trainingChanged || manualCodes(energy.activities).join() !== manualBefore))
    energy.planned = plannedTraining(energy.training, energy.weight?.kg, manualCodes(energy.activities)).map(rounded)
  if (!energy.ready) return energy

  const eatenBefore = energy.eaten.kcal
  const raw = context.seen(`/api/days/${date}/diary`) as DiaryDay | undefined
  if (raw) {
    // With waiting diary writes, eaten is the day's entries summed and rounded once, as the server does (adding the
    // change of the rounded totals to the rounded eaten rounded twice and could be 1 kcal off).
    const after = diaryWithPending(structuredClone(raw), date, writes, context)
    if (JSON.stringify(allEntries(after)) !== JSON.stringify(allEntries(raw))) {
      const sums = { ...energy.eaten }
      for (const key of Object.keys(sums) as (keyof typeof sums)[]) sums[key] = allEntries(after).reduce((sum, e) => sum + (e.nutrients[key] ?? 0), 0)
      energy.eaten = roundEaten(sums)
    }
  }

  const activityChange = kcalOf(energy.activities) - activitiesBefore
  const plannedChange = kcalOf(energy.planned ?? []) - plannedBefore
  const target = Math.round(energy.target + (activityChange + plannedChange) * energy.activityShare)
  const targetChange = target - energy.target
  const eatenChange = energy.eaten.kcal - eatenBefore
  energy.activityKcal += activityChange
  energy.creditedActivityKcal = Math.round(energy.activityKcal * energy.activityShare)
  if (energy.plannedKcal !== undefined) {
    // The server's sum is of the unrounded kcal: nothing left planned is 0, not what rounding the items left over.
    energy.plannedKcal = energy.planned?.length ? energy.plannedKcal + plannedChange : 0
    energy.creditedPlannedKcal = Math.round(energy.plannedKcal * energy.activityShare)
  }
  energy.target = target
  energy.left = target - energy.eaten.kcal
  energy.week.target += targetChange
  energy.week.eaten += eatenChange
  energy.week.left = energy.week.target - energy.week.eaten
  const weekDay = energy.week.days.find((d) => d.date === date)
  if (weekDay) {
    weekDay.eaten = energy.eaten.kcal
    if (weekDay.target !== null) weekDay.target += targetChange
  }
  return energy
}

// Waist

const neckOf = (write: Write) => (typeof write.body.neckCm === 'number' ? write.body.neckCm : null)
