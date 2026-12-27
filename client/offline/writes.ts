// The changes that can wait for a connection, each defined once: its url (one pattern, which its builder fills in and
// by which a queued one is recognised), what the status bar calls it, and what it changes in the answers the pages
// read until the server has it. queue.ts keeps and sends them (isQueueable, labelOf); common/api.ts lays the waiting
// ones over every answer it reads (applyPending). Where the server has the rule (activity kcal, rounding, which set
// details are kept, From training, the diary's changes and totals), its own function is used here and in
// diary-overlay.ts, which works out the diary's and the energy's sums.
import { weekOf } from '../../shared/dates.ts'
import { activityKcal } from '../../shared/energy.ts'
import { compareText } from '../../shared/text.ts'
import { detailsWithin, withSetDetail, type SetValues } from '../../shared/training/rules.ts'
import type { Asked } from '../../shared/training/instead.ts'
import { weekTotals, type WeekSources } from '../../shared/training/week.ts'
import { bandIdsOf, isBandIds } from '../../shared/training/bands.ts'
import { climbsWithin, isClimbCounts, withClimbs, type Climbs, type ClimbSession } from '../../shared/training/climbs.ts'
import type { Waist, WaistRow } from '../body/body-types.ts'
import type { DiaryDay, DiaryEntry } from '../diary/diary-types.ts'
import { getT, type Messages } from '../i18n/index.ts'
import type { DayActivity, Energy, Weights } from '../energy/nutrition-types.ts'
import type { SupplementDay } from '../supplements/supplement-types.ts'
import type { Day, DayEntry, Week } from '../training/types.ts'
import { addEntry, changedEntry, replaceEntry, withDiaryChanges, withEnergyChanges } from './diary-overlay.ts'

export type Method = 'POST' | 'PUT' | 'DELETE'

/**
 * A queueable change, ready to send, made by one of the builders below (`writes.sets(…)`): what the queue keeps
 * (queue.ts keeps more about it). `optimistic` is what it shows meanwhile: the server's answer with temporary ids
 * (log food, log combo, add activity) or `{ name }` (an extra exercise, a supplement: for the label; one swapped in: with
 * what it takes over). `A` is what the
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
 * The answers a change shows in as only the server can work out: of its own day, beside what its effects lay there, of
 * the other days of its week and of all days after it. Their saved copies are read again after it (saved-copies.ts). null: none.
 */
type OnServer = { ownDay?: AnswerPath[]; week?: AnswerPath[]; laterDays?: AnswerPath[] } | null

/**
 * label: its name in the status bar (i18n offline.writes), looked up when shown. path: its url after /api/, with its
 * parts by name ('days/:date/exercises/:exerciseId'): the builders fill it in, parse matches it.
 */
type Definition = {
  label: Exclude<keyof Messages['offline']['writes'], 'quoted' | 'extra'>
  methods: Method[]
  path: string
  effects: Effects
  onServer: OnServer
}

const at = (pattern: string) =>
  new RegExp(
    `^/api/${pattern}$`
      .replace(':date', '(?<date>[\\d-]+)')
      .replace(':id', '(?<id>-?\\d+)')
      .replace(':exerciseId', '(?<exerciseId>\\d+)')
      .replace(':insteadId', '(?<insteadId>\\d+)')
      .replace(':setNumber', '(?<setNumber>\\d+)')
      .replace(':colourId', '(?<colourId>\\d+)')
      .replace(':code', '(?<code>[^/]+)'),
  )

/** The day's entry of the exercise a write is about; undefined on another date, or when the exercise isn't on the day. */
const entryOf = (day: Day, write: Write, date: string) =>
  write.params.date === date ? day.entries.find((entry) => entry.exerciseId === Number(write.params.exerciseId)) : undefined

/** The same in what the energy counts the day's training from. */
const trainingOf = (energy: Energy, write: Write, date: string) =>
  write.params.date === date ? energy.training?.sources.find((source) => source.exerciseId === Number(write.params.exerciseId)) : undefined

/** The same in what the Training week is counted from, on the write's own date. */
const weekEntryOf = (sources: WeekSources, write: Write) =>
  sources.days.find((day) => day.date === write.params.date && day.exerciseId === Number(write.params.exerciseId))

const nothingAsked: Asked = { sets: '', reps: '', optional: false }

/** An exercise planned twice that day is skipped, and to do again, in both its entries. */
function setSkipped(entries: DayEntry[], exerciseId: number, skipped: boolean) {
  for (const entry of entries) if (entry.exerciseId === exerciseId) entry.skipped = skipped
}

/** The swapped-in one of a skipped exercise asks for nothing any more, once that is to do again or another is swapped in. */
function endSwap(entries: DayEntry[], exerciseId: number) {
  for (const entry of entries) if (entry.insteadOf === exerciseId) Object.assign(entry, nothingAsked, { insteadOf: undefined })
}

/** The same in what the week is counted from, on the write's own date. */
function endSwapInWeek(sources: WeekSources, { params }: Write) {
  for (const day of sources.days) if (day.date === params.date && day.insteadOf === Number(params.exerciseId)) delete day.insteadOf
}

/** The same in what the energy counts the day's training from; instead: only of the exercise swapped in, taken off the day. */
function endPlannedSwap(energy: Energy, { exerciseId, instead }: { exerciseId?: number; instead?: number }) {
  for (const source of energy.training?.sources ?? [])
    if (source.plan?.insteadOf !== undefined && (source.plan.insteadOf === exerciseId || source.exerciseId === instead)) source.plan = null
}

const neckOf = (write: Write) => (typeof write.body.neckCm === 'number' ? write.body.neckCm : null)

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

/** What an exercise swapped in takes over, as its change carries it; nothing on one that carries nothing. */
const askedOf = (write: Write): Asked => {
  const { sets, reps, optional } = { ...nothingAsked, ...(write.optimistic as Partial<Asked> | undefined) }
  return { sets, reps, optional }
}

/** An exercise's own effort goes with it when it is taken out of the day, as on the server; 0, the rest's, is no exercise's. */
const dropEffort = (day: Day, exerciseId: number) => (day.efforts = (day.efforts ?? []).filter((e) => e.exerciseId === 0 || e.exerciseId !== exerciseId))

const kinds = {
  logFood: {
    label: 'logFood',
    methods: ['POST'],
    path: 'days/:date/diary',
    onServer: { week: ['energy/:date'] }, // the week's kcal
    effects: { diary: (day, write, date, context) => write.params.date === date && addEntry(day, write.optimistic as DiaryEntry, context.realId) },
  },
  logCombo: {
    label: 'logCombo',
    methods: ['POST'],
    path: 'days/:date/diary/combo',
    onServer: { week: ['energy/:date'] },
    effects: {
      diary(day, write, date, context) {
        if (write.params.date !== date) return
        for (const entry of (write.optimistic as { entries?: DiaryEntry[] } | undefined)?.entries ?? []) addEntry(day, entry, context.realId)
      },
    },
  },
  changeEntry: {
    label: 'changeEntry',
    methods: ['PUT'],
    path: 'diary/:id',
    onServer: null, // (it does show in the energy of its week, but names no day)
    effects: { diary: (day, write, _date, context) => replaceEntry(day, Number(write.params.id), context.realId, (entry) => changedEntry(entry, write.body)) },
  },
  deleteEntry: {
    label: 'deleteEntry',
    methods: ['DELETE'],
    path: 'diary/:id',
    onServer: null, // (as changeEntry)
    effects: { diary: (day, write, _date, context) => replaceEntry(day, Number(write.params.id), context.realId, () => undefined) },
  },
  dayComplete: {
    label: 'dayComplete',
    methods: ['PUT'],
    path: 'days/:date/status',
    onServer: null,
    effects: { diary: (day, write, date) => write.params.date === date && (day.complete = write.body.complete === true) },
  },
  weighIn: {
    label: 'weighIn',
    methods: ['PUT', 'DELETE'],
    path: 'weights/:date',
    onServer: { ownDay: ['days/:date'], week: ['energy/:date'], laterDays: ['energy/:date', 'days/:date'] }, // the 7-day average, the body weight on Training
    effects: {
      weights(weights, write, { from, to }) {
        const { date } = write.params
        if (date < from || date > to) return
        weights.weighIns = weights.weighIns.filter((w) => w.date !== date)
        if (write.method === 'PUT') weights.weighIns.push({ date, kg: Number(write.body.kg) })
        weights.weighIns.sort((a, b) => a.date.localeCompare(b.date))
      },
      // The weigh-in of the day. Before any weigh-in the server knows of, it is the weight the kcal count with too.
      energy(energy, write, date) {
        if (write.params.date !== date) return
        const kg = write.method === 'PUT' ? Number(write.body.kg) : null
        const first = !energy.ready && energy.missing.includes('weight')
        if (!first) energy.weight = { ...energy.weight!, weighIn: kg }
        else if (kg === null) energy.weight = null
        else energy.weight = { kg, asOf: date, count: 1, fewDataPoints: true, weighIn: kg, changeKg: null, changePct: null, water: null }
      },
    },
  },
  supplement: {
    // The tick (or the amount) on the day.
    label: 'supplement',
    methods: ['PUT', 'DELETE'],
    path: 'supplements/:id/intake/:date',
    onServer: { ownDay: ['energy/:date'], week: ['energy/:date'], laterDays: ['energy/:date', 'supplements/day/:date'] }, // creatine's stores and water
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
    onServer: null,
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
    onServer: { week: ['energy/:date'] }, // the week's target
    effects: {
      energy(energy, write, date, { realId }) {
        const activity = write.optimistic as DayActivity | undefined
        if (write.params.date !== date || !activity) return
        if (energy.activities.some((a) => a.id !== null && realId(a.id) === realId(activity.id!))) return // already on the server
        const kg = energy.weight?.kg
        const kcal = activity.kcal ?? (kg === undefined ? null : activityKcal(activity.met, kg, activity.minutes)) // (unrounded, as the server keeps it)
        energy.activities.push({ ...activity, source: 'manual', kcal }) // (the server's answer to one it has taken names no source: saved-copies.ts)
      },
    },
  },
  deleteActivity: {
    label: 'deleteActivity',
    methods: ['DELETE'],
    path: 'activities/:id',
    onServer: null, // (as changeEntry)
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
    onServer: { week: ['energy/:date'] },
    effects: {
      energy(energy, write, date) {
        if (write.params.date !== date || !energy.training) return
        const { code } = write.params
        const overrides = energy.training.overrides.filter((o) => o.code !== code)
        if (write.method === 'PUT') overrides.push({ code, minutes: Number(write.body.minutes) })
        energy.training.overrides = overrides.sort((a, b) => compareText(a.code, b.code)) // (the server lists them by code)
      },
    },
  },
  sets: {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/exercises/:exerciseId',
    onServer: { week: ['energy/:date'], laterDays: ['days/:date'] }, // the week's target; last time, the record, a stall
    effects: {
      training(day, write, date) {
        if (write.params.date !== date) return
        const exerciseId = Number(write.params.exerciseId)
        const entry = entryOf(day, write, date)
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
        const day = weekEntryOf(sources, write)
        if (day) day.setsDone = setsDone
        else sources.days.push({ date, exerciseId, planned: [], setsDone, skipped: false }) // an extra
        if (day && write.method === 'DELETE') delete day.insteadOf
      },
      energy(energy, write, date) {
        const source = trainingOf(energy, write, date)
        if (source) source.setsDone = write.method === 'PUT' ? Number(write.body.setsDone) : 0
        if (source && write.method === 'DELETE') endPlannedSwap(energy, { instead: source.exerciseId })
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
    onServer: { week: ['energy/:date'] }, // the week's target, when one swapped in goes (the Training week lists an extra, but without a set it counts nothing)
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
      // One swapped in takes with it what it was asked for.
      week(sources, write) {
        const day = weekEntryOf(sources, write)
        if (day && write.method === 'DELETE' && !day.setsDone) delete day.insteadOf
      },
      energy(energy, write, date) {
        const source = trainingOf(energy, write, date)
        if (source && write.method === 'DELETE' && !source.setsDone) endPlannedSwap(energy, { instead: source.exerciseId })
      },
    },
  },
  skip: {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/exercises/:exerciseId/skip',
    onServer: { week: ['energy/:date'], laterDays: ['days/:date'] }, // the week's target; a stall
    effects: {
      training(day, write, date) {
        if (write.params.date !== date) return
        const exerciseId = Number(write.params.exerciseId)
        setSkipped(day.entries, exerciseId, write.method === 'PUT')
        if (write.method === 'DELETE') endSwap(day.entries, exerciseId)
      },
      week(sources, write) {
        const day = weekEntryOf(sources, write)
        if (day) day.skipped = write.method === 'PUT'
        if (write.method === 'DELETE') endSwapInWeek(sources, write)
      },
      energy(energy, write, date) {
        const source = trainingOf(energy, write, date)
        if (source) source.skipped = write.method === 'PUT'
        if (write.method === 'DELETE' && write.params.date === date) endPlannedSwap(energy, { exerciseId: Number(write.params.exerciseId) })
      },
    },
  },
  /**
   * Another exercise done instead of a planned one (PUT: that one skipped, the other on the day with what it takes over,
   * the Asked its change carries), or that taken back (DELETE: the server refuses it once the other has sets).
   */
  swap: {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/exercises/:exerciseId/instead/:insteadId',
    onServer: { week: ['energy/:date'], laterDays: ['days/:date'] }, // the week's target; a stall
    effects: {
      training(day, write, date) {
        if (write.params.date !== date) return
        const [exerciseId, insteadId] = [Number(write.params.exerciseId), Number(write.params.insteadId)]
        const planned = day.entries.find((e) => e.exerciseId === exerciseId)
        const instead = day.entries.find((e) => e.exerciseId === insteadId)
        if (write.method === 'DELETE') {
          if (instead?.insteadOf !== exerciseId || instead.setsDone > 0) return
          day.entries = day.entries.filter((e) => e !== instead)
          dropEffort(day, insteadId)
          setSkipped(day.entries, exerciseId, false)
          return
        }
        setSkipped(day.entries, exerciseId, true)
        endSwap(day.entries, exerciseId)
        if (instead && !instead.extra) return // (in the plan that day itself)
        const entry: DayEntry = { ...(instead ?? extraOf(write, insteadId, 0)), ...askedOf(write), insteadOf: planned && exerciseId }
        const others = day.entries.filter((e) => e !== instead)
        day.entries = planned ? others.flatMap((e) => (e === planned ? [e, entry] : [e])) : [...others, entry]
      },
      week(sources, write) {
        const { date } = write.params
        const [exerciseId, insteadId] = [Number(write.params.exerciseId), Number(write.params.insteadId)]
        const planned = weekEntryOf(sources, write)
        const instead = sources.days.find((day) => day.date === date && day.exerciseId === insteadId)
        if (write.method === 'DELETE') {
          if (instead && instead.setsDone > 0) return
          if (instead?.insteadOf === exerciseId) delete instead.insteadOf // (without it: a bouldering session, which takes over nothing)
          if (planned) planned.skipped = false
          return
        }
        if (!planned) return // nothing of it done or planned to come
        planned.skipped = true
        endSwapInWeek(sources, write)
        const asked = askedOf(write)
        if (!asked.sets || asked.optional || instead?.planned.length) return
        if (instead) instead.insteadOf = exerciseId
        else sources.days.push({ date, exerciseId: insteadId, planned: [], setsDone: 0, skipped: false, insteadOf: exerciseId })
      },
      energy(energy, write, date) {
        if (write.params.date !== date) return
        const [exerciseId, insteadId] = [Number(write.params.exerciseId), Number(write.params.insteadId)]
        const planned = trainingOf(energy, write, date)
        const instead = energy.training?.sources.find((source) => source.exerciseId === insteadId)
        if (write.method === 'DELETE' && instead && instead.setsDone > 0) return
        if (planned) planned.skipped = write.method === 'PUT'
        endPlannedSwap(energy, { exerciseId })
        const asked = askedOf(write)
        if (write.method === 'PUT' && instead && !instead.plan && asked.sets)
          instead.plan = { sets: asked.sets, minutes: null, optional: asked.optional, insteadOf: exerciseId }
      },
    },
  },
  setDetail: {
    label: 'sets',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/exercises/:exerciseId/sets/:setNumber',
    onServer: { laterDays: ['days/:date'] },
    effects: {
      training(day, write, date) {
        const entry = entryOf(day, write, date)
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
    onServer: { week: ['energy/:date'], laterDays: ['days/:date'] },
    effects: {
      training(day, write, date) {
        const entry = entryOf(day, write, date)
        if (entry) setSession(entry, climbed(write, { setsDone: entry.setsDone, climbs: entry.climbs ?? [] }))
      },
      week(sources, write, { from, to }) {
        const { date } = write.params
        if (date < from || date > to) return
        const exerciseId = Number(write.params.exerciseId)
        const day = weekEntryOf(sources, write)
        const { setsDone } = climbed(write, { setsDone: day?.setsDone ?? 0, climbs: [] })
        if (day) day.setsDone = setsDone
        else sources.days.push({ date, exerciseId, planned: [], setsDone, skipped: false }) // an extra
      },
      energy(energy, write, date) {
        const source = trainingOf(energy, write, date)
        if (source) source.setsDone = climbed(write, { setsDone: source.setsDone, climbs: [] }).setsDone
      },
    },
  },
  setting: {
    label: 'setting',
    methods: ['PUT'],
    path: 'days/:date/exercises/:exerciseId/setting',
    onServer: { ownDay: ['days/:date'], laterDays: ['days/:date'] }, // one taken back: the one before it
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
    onServer: null,
    effects: { training: (day, write, date) => write.params.date === date && (day.note = String(write.body.note ?? '')) },
  },
  effort: {
    label: 'effort',
    methods: ['PUT', 'DELETE'],
    path: 'days/:date/efforts/:exerciseId',
    onServer: { laterDays: ['days/:date'] },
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
type AtSwap = AtExercise & { insteadId: number }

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
  /** Does insteadId instead of exerciseId that day. shown while it waits: its name and what it takes over (askedInstead). */
  swap: (at: AtSwap, shown: Asked & { name: string }) => make(kinds.swap, 'PUT', at, {}, shown),
  /** Takes the swap back; sets the one swapped in got on another device meanwhile refuse it. */
  undoSwap: (at: AtSwap) => make(kinds.swap, 'DELETE', at),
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

/** Lays the waiting diary changes of a date over its diary. */
const layDiary = (date: string, writes: readonly PendingWrite[], context: OverlayContext) => (day: DiaryDay) =>
  each(writes, 'diary', (effect, write) => effect(day, write, date, context))

/** The url after /api/ that reads an answer; the query (from, to) is read by apply. */
type AnswerPath = 'days/:date/diary' | 'energy/:date' | 'days/:date' | 'weeks/:date' | 'weights' | 'supplements/day/:date' | 'waist/:date' | 'waist'

type Answer = {
  path: AnswerPath
  /** What it reads first, filled in with its parts (the energy works out "eaten" from the day's diary as seen). */
  needs?: string[]
  apply: (data: unknown, params: Record<string, string>, query: URLSearchParams, writes: readonly PendingWrite[], context: OverlayContext) => unknown
}

/** The answers the waiting writes show in, one per url, each with what its effects need. */
const answerList: Answer[] = [
  { path: 'days/:date/diary', apply: (data, { date }, _query, writes, context) => withDiaryChanges(data as DiaryDay, layDiary(date, writes, context)) },
  {
    path: 'energy/:date',
    needs: ['days/:date/diary'],
    apply(data, { date }, _query, writes, context) {
      const diary = context.seen(fill('days/:date/diary', { date })) as DiaryDay | undefined
      const lay = (energy: Energy) => each(writes, 'energy', (effect, write) => effect(energy, write, date, context))
      return withEnergyChanges(
        data as Energy,
        date,
        lay,
        diary && { before: diary, after: withDiaryChanges(structuredClone(diary), layDiary(date, writes, context)) },
      )
    },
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

/** Whether queueable changes show in the answer of url at all. */
export const showsChanges = (url: string) => answerOf(url) !== undefined

/**
 * Whether changes may show in the answer of url, by the date alone: it is of the day of one of them, or one names no day
 * (an entry, by its id).
 */
export function mayShowIn(url: string, changes: readonly PendingWrite[]) {
  const found = answerOf(url)
  return found !== undefined && changes.some((change) => [undefined, found.params.date].includes(parse(change)?.params.date))
}

/** Whether data, an answer of url, was given before one of the changes: laid over it, they change it. */
export function lacks(url: string, data: unknown, changes: readonly PendingWrite[], context: OverlayContext) {
  const found = answerOf(url)
  if (!found || data === null || typeof data !== 'object') return false
  const laid = (writes: readonly PendingWrite[]) => JSON.stringify(found.answer.apply(structuredClone(data), found.params, found.query, writes, context))
  return laid(changes) !== laid([])
}

/** Whether a change shows in the answer of url as only the server can work out (OnServer): a copy from before it is behind. */
export function onlyServerKnows(change: PendingWrite, url: string) {
  const write = parse(change)
  const found = answerOf(url)
  const [on, date] = [write?.params.date, found?.params.date]
  if (!write?.definition.onServer || !found || !on || !date) return false
  const { ownDay, week, laterDays } = write.definition.onServer
  const { path } = found.answer
  if (on === date) return ownDay?.includes(path) === true
  return (weekOf(on).start === weekOf(date).start && week?.includes(path) === true) || (on < date && laterDays?.includes(path) === true)
}

/** The answer of a GET with the waiting writes laid over it. `data` is a copy and may be changed. */
export function applyPending(url: string, data: unknown, writes: readonly PendingWrite[], context: OverlayContext): unknown {
  if (!writes.length || data === null || typeof data !== 'object') return data
  const found = answerOf(url)
  return found ? found.answer.apply(data, found.params, found.query, writes, context) : data
}
