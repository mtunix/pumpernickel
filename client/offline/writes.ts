// The changes that can wait for a connection, each defined once: its url (one pattern, which its builder fills in and
// by which a queued one is recognised), what the status bar calls it, and what it changes in the answers the pages
// read until the server has it. queue.ts keeps and sends them
// (isQueueable, labelOf); common/api.ts lays the waiting ones over every answer it reads (applyPending). Where the
// server has the rule (activity kcal, rounding, which set details are kept, From training, the diary's changes and
// totals), its own function is used here.
import { fromTraining, manualCodes, plannedTraining } from '../../shared/activities/from-training.ts'
import { changedEntry as changeOf, InputError, snapshot, totals } from '../../shared/diary/rules.ts'
import { activityKcal, roundEaten } from '../../shared/energy.ts'
import { round } from '../../shared/food-data/item.ts'
import { detailsWithin, withSetDetail, type SetValues } from '../../shared/training/rules.ts'
import { weekTotals, type WeekSources } from '../../shared/training/week.ts'
import { bandIdsOf, isBandIds } from '../../shared/training/bands.ts'
import { climbsWithin, isClimbCounts, withClimbs, type Climbs, type ClimbSession } from '../../shared/training/climbs.ts'
import type { Waist, WaistRow } from '../body/body-types.ts'
import type { DiaryDay, DiaryEntry } from '../diary/diary-types.ts'
import { getT, type Messages } from '../i18n/index.ts'
import type { DayActivity, Energy, Weights } from '../energy/nutrition-types.ts'
import type { SupplementDay } from '../supplements/supplement-types.ts'
import type { Day, DayEntry, Week } from '../training/types.ts'

export type Method = 'POST' | 'PUT' | 'DELETE'

/**
 * A queueable change, ready to send, made by one of the builders below (`writes.sets(…)`): what the queue keeps
 * (queue.ts keeps more about it). `optimistic` is what it shows meanwhile: the server's answer with temporary ids
 * (log food, log combo, add activity) or `{ name }` (an extra exercise, a supplement: for the label). `A` is what the
 * server answers, never set: it only types what sending it resolves to.
 */
export type PendingWrite<A = unknown> = { method: Method; url: string; body?: unknown; optimistic?: unknown; readonly answer?: A }

export type OverlayContext = {
  realId: (id: number) => number // temporary → real id once known
  seen: (url: string) => unknown // the last raw answer of this session for a url (the energy needs the day's diary)
}

type Body = Record<string, unknown>
/** A waiting write as its definition sees it: the parts of its url by name. */
type Write = { method: string; params: Record<string, string>; body: Body; optimistic: unknown }
type Range = { from: string; to: string }

/** What a write changes in each answer it shows in. Each gets a copy it may change, and the answer's date or range. */
type Effects = {
  diary?: (day: DiaryDay, write: Write, date: string, context: OverlayContext) => void // GET /api/days/:date/diary
  training?: (day: Day, write: Write, date: string) => void // GET /api/days/:date
  week?: (sources: WeekSources, write: Write, range: Range) => void // GET /api/weeks/:date (what it is counted from)
  energy?: (energy: Energy, write: Write, date: string, context: OverlayContext) => void // GET /api/energy/:date (eaten: from the diary)
  weights?: (weights: Weights, write: Write, range: Range) => void // GET /api/weights?from&to
  waist?: (waist: Waist, write: Write, date: string) => void // GET /api/waist/:date
  waistList?: (rows: WaistRow[], write: Write, range: Range) => WaistRow[] // GET /api/waist?from&to
  supplements?: (day: SupplementDay, write: Write, date: string) => void // GET /api/supplements/day/:date
}

/**
 * label: its name in the status bar (i18n offline.writes), looked up when shown. path: its url after /api/, with its
 * parts by name ('days/:date/exercises/:exerciseId'): the builders fill it in, parse matches it.
 */
type Definition = { label: Exclude<keyof Messages['offline']['writes'], 'quoted' | 'extra'>; methods: Method[]; path: string; effects: Effects }

const at = (pattern: string) =>
  new RegExp(
    `^/api/${pattern}$`
      .replace(':date', '(?<date>[\\d-]+)')
      .replace(':id', '(?<id>-?\\d+)')
      .replace(':exerciseId', '(?<exerciseId>\\d+)')
      .replace(':setNumber', '(?<setNumber>\\d+)')
      .replace(':colourId', '(?<colourId>\\d+)')
      .replace(':code', '(?<code>[^/]+)'),
  )

/** A session with a waiting row of boulders in it; as it was when the server would refuse the row. */
const climbed = (write: Write, session: ClimbSession) =>
  isClimbCounts(write.body) ? withClimbs(session, { ...write.body, colourId: Number(write.params.colourId) }) : session

/** Puts a session into its entry of the day, without climbs when it has none, as the server sends it. */
function setSession(entry: DayEntry, { setsDone, climbs }: ClimbSession) {
  entry.setsDone = setsDone
  if (climbs.length) entry.climbs = climbs
  else delete entry.climbs
}

/** An extra that isn't on the day as it was read, with the name its change carries (one queued by an older app: a sets PUT of 0). */
const extraOf = (write: Write, exerciseId: number, setsDone: number): DayEntry => ({
  exerciseId,
  name: (write.optimistic as { name?: string } | undefined)?.name ?? getT().offline.writes.extra,
  sets: '',
  reps: '',
  notes: '',
  optional: false,
  setsDone,
  extra: true,
  skipped: false,
  details: [],
  previous: null,
})

/** An exercise's own effort goes with it when it is taken out of the day, as on the server; 0, the rest's, is no exercise's. */
const dropEffort = (day: Day, exerciseId: number) => (day.efforts = (day.efforts ?? []).filter((e) => e.exerciseId === 0 || e.exerciseId !== exerciseId))

const kinds = {
  logFood: {
    label: 'logFood',
    methods: ['POST'],
    path: 'days/:date/diary',
    effects: { diary: (day, write, date, context) => write.params.date === date && addEntry(day, write.optimistic as DiaryEntry, context) },
  },
  logCombo: {
    label: 'logCombo',
    methods: ['POST'],
    path: 'days/:date/diary/combo',
    effects: {
      diary(day, write, date, context) {
        if (write.params.date !== date) return
        for (const entry of (write.optimistic as { entries?: DiaryEntry[] } | undefined)?.entries ?? []) addEntry(day, entry, context)
      },
    },
  },
  changeEntry: {
    label: 'changeEntry',
    methods: ['PUT'],
    path: 'diary/:id',
    effects: { diary: (day, write, _date, context) => replaceEntry(day, Number(write.params.id), context, (entry) => changedEntry(entry, write.body)) },
  },
  deleteEntry: {
    label: 'deleteEntry',
    methods: ['DELETE'],
    path: 'diary/:id',
    effects: { diary: (day, write, _date, context) => replaceEntry(day, Number(write.params.id), context, () => undefined) },
  },
  dayComplete: {
    label: 'dayComplete',
    methods: ['PUT'],
    path: 'days/:date/status',
    effects: { diary: (day, write, date) => write.params.date === date && (day.complete = write.body.complete === true) },
  },
  weighIn: {
    label: 'weighIn',
    methods: ['PUT', 'DELETE'],
    path: 'weights/:date',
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
  supplement: {
    // The tick (or the amount) on the day; creatine's stores and water need the server.
    label: 'supplement',
    methods: ['PUT', 'DELETE'],
    path: 'supplements/:id/intake/:date',
    effects: {
      supplements(day, write, date) {
        if (write.params.date !== date) return
        const item = day.items.find((i) => i.id === Number(write.params.id))
        if (!item) return
        item.amount = write.method === 'DELETE' ? null : typeof write.body.amount === 'number' ? write.body.amount : item.dose
      },
    },
  },
  waist: {
    label: 'waist',
    methods: ['PUT', 'DELETE'],
    path: 'waist/:date',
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
  addActivity: {
    label: 'addActivity',
    methods: ['POST'],
    path: 'days/:date/activities',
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
  deleteActivity: {
    label: 'deleteActivity',
    methods: ['DELETE'],
    path: 'activities/:id',
    effects: {
      energy(energy, write, _date, { realId }) {
        const id = realId(Number(write.params.id))
        energy.activities = energy.activities.filter((a) => !(a.source === 'manual' && a.id !== null && realId(a.id) === id))
      },
    },
  },
  trainingMinutes: {
    label: 'trainingMinutes',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/training-minutes/:code',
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
  sets: {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/exercises/:exerciseId',
    effects: {
      training(day, write, date) {
        if (write.params.date !== date) return
        const exerciseId = Number(write.params.exerciseId)
        const entry = day.entries.find((e) => e.exerciseId === exerciseId)
        if (write.method === 'PUT') {
          const setsDone = Number(write.body.setsDone)
          if (entry) {
            entry.details = detailsWithin(entry.details, setsDone)
            setSession(entry, { setsDone, climbs: climbsWithin(entry.climbs ?? [], setsDone) })
          } else day.entries.push(extraOf(write, exerciseId, setsDone))
        } else {
          dropEffort(day, exerciseId)
          if (entry?.extra) day.entries = day.entries.filter((e) => e !== entry)
          else if (entry) {
            entry.details = []
            setSession(entry, { setsDone: 0, climbs: [] })
          }
        }
      },
      week(sources, write, { from, to }) {
        const { date } = write.params
        if (date < from || date > to) return
        const exerciseId = Number(write.params.exerciseId)
        const setsDone = write.method === 'PUT' ? Number(write.body.setsDone) : 0
        const day = sources.days.find((d) => d.date === date && d.exerciseId === exerciseId)
        if (day) day.setsDone = setsDone
        else sources.days.push({ date, exerciseId, planned: [], setsDone, skipped: false }) // an extra
      },
      energy(energy, write, date) {
        const source = write.params.date === date && energy.training?.sources.find((s) => s.exerciseId === Number(write.params.exerciseId))
        if (source) source.setsDone = write.method === 'PUT' ? Number(write.body.setsDone) : 0
      },
    },
  },
  /**
   * An extra put on a day without a set (PUT: one on it already stays as it is), or taken off it while it has none
   * (DELETE: the server refuses it when it has one by then).
   */
  extra: {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/extras/:exerciseId',
    effects: {
      training(day, write, date) {
        if (write.params.date !== date) return
        const exerciseId = Number(write.params.exerciseId)
        const entry = day.entries.find((e) => e.exerciseId === exerciseId)
        if (write.method === 'PUT') {
          if (!entry) day.entries.push(extraOf(write, exerciseId, 0))
          return
        }
        if (entry && entry.setsDone > 0) return
        day.entries = day.entries.filter((e) => e.exerciseId !== exerciseId || !e.extra)
        dropEffort(day, exerciseId)
      },
    },
  },
  skip: {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/exercises/:exerciseId/skip',
    effects: {
      training(day, write, date) {
        const entry = write.params.date === date && day.entries.find((e) => e.exerciseId === Number(write.params.exerciseId))
        if (entry) entry.skipped = write.method === 'PUT'
      },
      week(sources, write) {
        const day = sources.days.find((d) => d.date === write.params.date && d.exerciseId === Number(write.params.exerciseId))
        if (day) day.skipped = write.method === 'PUT'
      },
      energy(energy, write, date) {
        const source = write.params.date === date && energy.training?.sources.find((s) => s.exerciseId === Number(write.params.exerciseId))
        if (source) source.skipped = write.method === 'PUT'
      },
    },
  },
  setDetail: {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/exercises/:exerciseId/sets/:setNumber',
    effects: {
      training(day, write, date) {
        const entry = write.params.date === date && day.entries.find((e) => e.exerciseId === Number(write.params.exerciseId))
        if (!entry || write.method !== 'PUT') return
        const reps = (write.body.reps as number | null | undefined) ?? null
        const weightKg = (write.body.weightKg as number | null | undefined) ?? null
        const easierReps = (write.body.easierReps as number | null | undefined) ?? null
        const timedReps = (write.body.timedReps as number | null | undefined) ?? null
        const bands = isBandIds(write.body.bands) ? bandIdsOf(write.body.bands) : null // sorted, as the server keeps them
        const detail = { setNumber: Number(write.params.setNumber), reps, weightKg, easierReps, timedReps, bands }
        entry.details = withSetDetail(entry.details, entry.setsDone, detail)
      },
    },
  },
  climbs: {
    // The first boulders of a session log it, as on the server (shared/training/climbs.ts).
    label: 'climbs',
    methods: ['PUT'],
    path: 'days/:date/exercises/:exerciseId/climbs/:colourId',
    effects: {
      training(day, write, date) {
        const entry = write.params.date === date && day.entries.find((e) => e.exerciseId === Number(write.params.exerciseId))
        if (entry) setSession(entry, climbed(write, { setsDone: entry.setsDone, climbs: entry.climbs ?? [] }))
      },
      week(sources, write, { from, to }) {
        const { date } = write.params
        if (date < from || date > to) return
        const exerciseId = Number(write.params.exerciseId)
        const day = sources.days.find((d) => d.date === date && d.exerciseId === exerciseId)
        const { setsDone } = climbed(write, { setsDone: day?.setsDone ?? 0, climbs: [] })
        if (day) day.setsDone = setsDone
        else sources.days.push({ date, exerciseId, planned: [], setsDone, skipped: false }) // an extra
      },
      energy(energy, write, date) {
        const source = write.params.date === date && energy.training?.sources.find((s) => s.exerciseId === Number(write.params.exerciseId))
        if (source) source.setsDone = climbed(write, { setsDone: source.setsDone, climbs: [] }).setsDone
      },
    },
  },
  setting: {
    label: 'setting',
    methods: ['PUT'],
    path: 'days/:date/exercises/:exerciseId/setting',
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
  dayNote: {
    label: 'dayNote',
    methods: ['PUT'],
    path: 'days/:date/note',
    effects: { training: (day, write, date) => write.params.date === date && (day.note = String(write.body.note ?? '')) },
  },
  effort: {
    label: 'effort',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/efforts/:exerciseId',
    effects: {
      training(day, write, date) {
        if (write.params.date !== date) return
        const exerciseId = Number(write.params.exerciseId)
        const others = (day.efforts ?? []).filter((effort) => effort.exerciseId !== exerciseId)
        day.efforts = write.method === 'PUT' ? [...others, { exerciseId, rpe: Number(write.body.rpe) }].sort((a, b) => a.exerciseId - b.exerciseId) : others
      },
    },
  },
} satisfies Record<string, Definition>

const definitions = Object.values(kinds as Record<string, Definition>).map((kind) => ({ ...kind, matcher: at(kind.path) }))

function parse(write: { method: string; url: string; body?: unknown; optimistic?: unknown }): (Write & { definition: Definition }) | undefined {
  for (const definition of definitions) {
    if (!definition.methods.includes(write.method as Method)) continue
    const match = write.url.match(definition.matcher)
    if (match) return { definition, method: write.method, params: { ...match.groups }, body: (write.body ?? {}) as Body, optimistic: write.optimistic }
  }
  return undefined
}

type Params = Record<string, string | number>

/** The url of a kind's path with its parts filled in: days/:date/note with { date } is /api/days/2026-11-10/note. */
const fill = (path: string, params: Params) => `/api/${path}`.replace(/:(\w+)/g, (_, name: string) => String(params[name]))

function make<A = unknown>(kind: Definition, method: Method, params: Params, body?: unknown, optimistic?: unknown): PendingWrite<A> {
  const write: PendingWrite<A> = { method, url: fill(kind.path, params) }
  if (body !== undefined) write.body = body
  if (optimistic !== undefined) write.optimistic = optimistic
  return write
}

type At = { date: string }
type AtExercise = { date: string; exerciseId: number }

/**
 * The queueable changes, one builder each: a page says which change it makes and the builder makes its url, body and
 * what it shows meanwhile. Send one with api.send (common/api.ts). A null value takes the change back (DELETE).
 */
export const writes = {
  /** answer: the entry as the server will answer it, with a temporary id (optimistic.ts). */
  logFood: (at: At, body: object, answer: DiaryEntry) => make<DiaryEntry>(kinds.logFood, 'POST', at, body, answer),
  logCombo: (at: At, body: object, answer: { entries: DiaryEntry[] }) => make<{ entries: DiaryEntry[] }>(kinds.logCombo, 'POST', at, body, answer),
  changeEntry: (at: { id: number }, body: object) => make<DiaryEntry>(kinds.changeEntry, 'PUT', at, body),
  deleteEntry: (at: { id: number }) => make<void>(kinds.deleteEntry, 'DELETE', at),
  dayComplete: (at: At, complete: boolean) => make(kinds.dayComplete, 'PUT', at, { complete }),
  weighIn: (at: At, kg: number | null) => (kg === null ? make(kinds.weighIn, 'DELETE', at) : make(kinds.weighIn, 'PUT', at, { kg })),
  /** amount: the day's total of it (a resent tap can't count twice); name: for the status bar. */
  supplementIntake: (at: { id: number; date: string }, amount: number | null, name: string) =>
    amount === null ? make(kinds.supplement, 'DELETE', at) : make(kinds.supplement, 'PUT', at, { amount }, { name }),
  waist: (at: At, body: { cm: number; neckCm: number | null } | null) => (body === null ? make(kinds.waist, 'DELETE', at) : make(kinds.waist, 'PUT', at, body)),
  /** answer: the activity with a temporary id (optimistic.ts). */
  addActivity: (at: At, body: object, answer: DayActivity) => make<DayActivity>(kinds.addActivity, 'POST', at, body, answer),
  deleteActivity: (at: { id: number }) => make<void>(kinds.deleteActivity, 'DELETE', at),
  trainingMinutes: (at: { date: string; code: string }, minutes: number | null) =>
    minutes === null ? make(kinds.trainingMinutes, 'DELETE', at) : make(kinds.trainingMinutes, 'PUT', at, { minutes }),
  sets: (at: AtExercise, setsDone: number | null) => (setsDone === null ? make(kinds.sets, 'DELETE', at) : make(kinds.sets, 'PUT', at, { setsDone })),
  /** Puts an exercise on the day without a set; sets logged on another device meanwhile stay. name: shown while it waits. */
  addExtra: (at: AtExercise, name: string | undefined) => make(kinds.extra, 'PUT', at, {}, { name }),
  /** Takes an extra without sets off the day (sets null: whatever it has). */
  removeExtra: (at: AtExercise) => make(kinds.extra, 'DELETE', at),
  setDetail: (at: AtExercise & { setNumber: number }, values: SetValues) => make(kinds.setDetail, 'PUT', at, values),
  /** The boulders of one colour, the whole row (all 0: none). */
  climbs: (at: AtExercise, { colourId, ...counts }: Climbs) => make(kinds.climbs, 'PUT', { ...at, colourId }, counts),
  skip: (at: AtExercise, skipped: boolean) => (skipped ? make(kinds.skip, 'PUT', at, {}) : make(kinds.skip, 'DELETE', at)),
  /** value null takes this date's change back; before: what it was until now, for the sessions logged before. */
  setting: (at: AtExercise, value: number | null, before?: number) => make(kinds.setting, 'PUT', at, before === undefined ? { value } : { value, before }),
  dayNote: (at: At, note: string) => make(kinds.dayNote, 'PUT', at, { note }),
  /** The day's effort for an exercise with its own (exerciseId 0: the rest). */
  effort: (at: AtExercise, rpe: number | null) => (rpe === null ? make(kinds.effort, 'DELETE', at) : make(kinds.effort, 'PUT', at, { rpe })),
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

type Answer = {
  /** The url after /api/ that reads it ('energy/:date'); the query (from, to) is read by apply. */
  path: string
  /** What it reads first, filled in with its parts (the energy works out "eaten" from the day's diary as seen). */
  needs?: string[]
  apply: (data: unknown, params: Record<string, string>, query: URLSearchParams, writes: readonly PendingWrite[], context: OverlayContext) => unknown
}

/** The answers the waiting writes show in, one per url, each with what its effects need. */
const answerList: Answer[] = [
  { path: 'days/:date/diary', apply: (data, { date }, _query, writes, context) => diaryWithPending(data as DiaryDay, date, writes, context) },
  {
    path: 'energy/:date',
    needs: ['days/:date/diary'],
    apply: (data, { date }, _query, writes, context) => energyWithPending(data as Energy, date, writes, context),
  },
  {
    path: 'days/:date',
    apply(data, { date }, _query, writes) {
      each(writes, 'training', (effect, write) => effect(data as Day, write, date))
      return data
    },
  },
  {
    path: 'weeks/:date',
    apply(data, _params, _query, writes) {
      const week = data as Week
      const { sources } = week
      if (!sources) return week // a copy of an older version: it stays as it was
      each(writes, 'week', (effect, write) => effect(sources, write, { from: week.start, to: week.end }))
      week.groups = weekTotals(week.groups, sources)
      return week
    },
  },
  {
    path: 'weights',
    apply(data, _params, query, writes) {
      const range = { from: query.get('from') ?? '', to: query.get('to') ?? '' }
      each(writes, 'weights', (effect, write) => effect(data as Weights, write, range))
      return data
    },
  },
  {
    path: 'supplements/day/:date',
    apply(data, { date }, _query, writes) {
      each(writes, 'supplements', (effect, write) => effect(data as SupplementDay, write, date))
      return data
    },
  },
  {
    path: 'waist/:date',
    apply(data, { date }, _query, writes) {
      each(writes, 'waist', (effect, write) => effect(data as Waist, write, date))
      return data
    },
  },
  {
    path: 'waist',
    apply(data, _params, query, writes) {
      const range = { from: query.get('from') ?? '0000', to: query.get('to') ?? '9999' }
      let rows = data as WaistRow[]
      each(writes, 'waistList', (effect, write) => (rows = effect(rows, write, range)))
      return rows
    },
  },
]
const answers = answerList.map((answer) => ({ ...answer, matcher: at(answer.path) }))

/** The answer that reads a url, with the url's parts by name and its query. */
function answerOf(url: string) {
  const [path, search = ''] = url.split('?')
  for (const answer of answers) {
    const match = path.match(answer.matcher)
    if (match) return { answer, params: { ...match.groups }, query: new URLSearchParams(search) }
  }
  return undefined
}

/** The urls to read before a url, so the waiting writes can be laid over it (the energy needs the day's diary). */
export function needsBefore(url: string): string[] {
  const found = answerOf(url)
  return found?.answer.needs?.map((path) => fill(path, found.params)) ?? []
}

/** The answer of a GET with the waiting writes laid over it. `data` is a copy and may be changed. */
export function applyPending(url: string, data: unknown, writes: readonly PendingWrite[], context: OverlayContext): unknown {
  if (!writes.length || data === null || typeof data !== 'object') return data
  const found = answerOf(url)
  return found ? found.answer.apply(data, found.params, found.query, writes, context) : data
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
  const raw = context.seen(fill('days/:date/diary', { date })) as DiaryDay | undefined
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
