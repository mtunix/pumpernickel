// Which saved answers each kind of change leaves behind (offline/writes.ts: effects and onServer, saved-copies.ts reads
// them again), against what the server really answers before and after it.
import { optimisticQuick } from '../offline/optimistic.ts'
import { onTaken, realId, resetQueue, tempId } from '../offline/queue.ts'
import { lacks, onlyServerKnows, type PendingWrite, writes } from '../offline/writes.ts'
import { startTestApi } from '../testing/test-api.ts'
import type { DiaryDay } from '../diary/diary-types.ts'
import type { Energy } from '../energy/nutrition-types.ts'
import { api } from './api.ts'

const date = '2026-11-03' // a Tuesday
/** The days looked at: the one before it, itself, the one after, and a week later. */
const days = { 'day before': '2026-11-02', 'own day': date, 'day after': '2026-11-04', 'week later': '2026-11-10' }

const urls = new Map([
  ...Object.entries(days).flatMap(([name, d]) => [
    [`/api/days/${d}/diary`, `diary, ${name}`] as const,
    [`/api/energy/${d}`, `energy, ${name}`] as const,
    [`/api/days/${d}`, `training, ${name}`] as const,
    [`/api/supplements/day/${d}`, `supplements, ${name}`] as const,
    [`/api/waist/${d}`, `waist, ${name}`] as const,
  ]),
  ['/api/weeks/2026-11-02?from=2026-11-03', 'training week'],
  ['/api/weights?from=2026-10-01&to=2026-11-10', 'weights'],
  ['/api/waist?from=2026-10-01&to=2026-11-10', 'waist list'],
])

/** The server with something of everything a change can be about. */
async function setup() {
  await resetQueue()
  const server = startTestApi()
  const make = async (method: 'post' | 'put', url: string, body: object) => {
    const answer = await server[method](url).send(body)
    if (answer.status >= 300) throw new Error(`${url}: ${JSON.stringify(answer.body)}`)
  }
  await make('put', '/api/profile', { validFrom: '2026-10-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  await make('put', '/api/weights/2026-11-01', { kg: 80 })
  await make('post', '/api/groups', { name: 'Chest' })
  for (const name of ['Bench', 'Rows', 'Bouldering']) await make('post', '/api/exercises', { name, groupIds: [1] })
  await make('put', '/api/exercises/3', { name: 'Bouldering', groupIds: [1], measure: 'reps', archived: false, track: 'climbs', ownEffort: true })
  await make('put', '/api/training-activities/1', { activityCode: '02054', minutesPerSet: 5 })
  await make('put', '/api/training-activities/2', { activityCode: '02050', minutesPerSet: 4 })
  await make('put', '/api/training-activities/3', { activityCode: '15537', minutesPerSet: 90 })
  await make('post', '/api/gyms', { name: 'Hall', colours: [{ name: 'Blue', swatch: 'blue' }] })
  for (const weekday of [1, 2, 3])
    for (const exerciseId of [1, 3]) await make('post', '/api/plan', { weekday, exerciseId, sets: '3', reps: '8', notes: '', optional: false })
  await make('post', '/api/supplements', { name: 'Creatine', dose: 5, unit: 'g', waterKg: 1 })
  await make('post', '/api/your-foods', { name: 'Skyr', unit: 'g', nutrients: { kcal: 60 } })
  await make('post', '/api/combos', { name: 'Breakfast', items: [{ foodId: 1, amount: 200 }] })
  return server
}

test('every kind of change: the answers it changes on the server are found, but those named here', async () => {
  const server = await setup()
  const entry = async () => ((await server.get(`/api/days/${date}/diary`)).body as DiaryDay).meals.flatMap((meal) => meal.entries)[0].id
  const activity = async () => ((await server.get(`/api/energy/${date}`)).body as Energy).activities.find((a) => a.source === 'manual')!.id!
  const on = { date, exerciseId: 1 }
  const extra = { date, exerciseId: 2 }
  const soup = { meal: 'lunch' as const, quick: { name: 'Soup', nutrients: { kcal: 640 } } }
  const hike = { id: tempId(), code: '17080', name: 'Hike', met: 5, minutes: 60, kcal: null, source: 'manual' as const, note: '' }
  // One of each, in an order the server takes them in. (A kind without one is an error of types here.)
  const kinds: Record<keyof typeof writes, (() => PendingWrite | Promise<PendingWrite>)[]> = {
    logFood: [() => writes.logFood({ date }, soup, optimisticQuick(date, soup))],
    changeEntry: [async () => writes.changeEntry({ id: await entry() }, { nutrients: { kcal: 333 } })],
    deleteEntry: [async () => writes.deleteEntry({ id: await entry() })],
    logCombo: [() => writes.logCombo({ date }, { comboId: 1, meal: 'lunch' }, { entries: [optimisticQuick(date, soup)] })],
    dayComplete: [() => writes.dayComplete({ date }, true)],
    weighIn: [() => writes.weighIn({ date }, 79), () => writes.weighIn({ date }, null)],
    waist: [() => writes.waist({ date }, { cm: 85, neckCm: 38 }), () => writes.waist({ date }, null)],
    supplementIntake: [() => writes.supplementIntake({ id: 1, date }, 5, 'Creatine'), () => writes.supplementIntake({ id: 1, date }, null, 'Creatine')],
    addActivity: [() => writes.addActivity({ date }, { code: '17080', minutes: 60 }, hike as never)],
    deleteActivity: [async () => writes.deleteActivity({ id: await activity() })],
    swap: [() => writes.swap({ ...on, insteadId: 2 }, { name: 'Rows', sets: '3', reps: '8', optional: false })],
    undoSwap: [() => writes.undoSwap({ ...on, insteadId: 2 })],
    sets: [() => writes.sets(on, 3)],
    setDetail: [() => writes.setDetail({ ...on, setNumber: 2 }, { reps: 8, weightKg: 60 } as never)],
    trainingMinutes: [() => writes.trainingMinutes({ date, code: '02054' }, 50), () => writes.trainingMinutes({ date, code: '02054' }, null)],
    effort: [() => writes.effort({ date, exerciseId: 0 }, 8), () => writes.effort({ date, exerciseId: 0 }, null)],
    setting: [() => writes.setting(on, 5), () => writes.setting(on, null)],
    climbs: [() => writes.climbs({ date, exerciseId: 3 }, { colourId: 1, flashes: 1, sends: 0, tries: 0 })],
    addExtra: [() => writes.addExtra(extra, 'Rows')],
    removeExtra: [() => writes.removeExtra(extra)],
    skip: [() => writes.skip(on, true), () => writes.skip(on, false)],
    dayNote: [() => writes.dayNote({ date }, 'hello')],
  }

  let taken: PendingWrite | undefined
  onTaken((change) => (taken = change))
  const readAll = async () => new Map(await Promise.all([...urls.keys()].map(async (url) => [url, (await server.get(url)).body as unknown] as const)))
  const missed = new Set<string>()
  let before = await readAll()
  for (const [kind, changes] of Object.entries(kinds))
    for (const change of changes) {
      await api.send(await change())
      const after = await readAll()
      for (const [url, name] of urls) {
        if (JSON.stringify(before.get(url)) === JSON.stringify(after.get(url))) continue
        const found = lacks(url, before.get(url), [taken!], { realId, seen: (of) => before.get(of) }) || onlyServerKnows(taken!, url)
        if (!found) missed.add(`${kind}: ${name}`)
      }
      before = after
    }
  expect([...missed]).toEqual([
    // the week's kcal: these changes name no day (docs/reference/offline.md)
    'changeEntry: energy, day before',
    'changeEntry: energy, day after',
    'deleteEntry: energy, day before',
    'deleteEntry: diary, day after', // (what can be copied from yesterday)
    'deleteEntry: energy, day after',
    'deleteActivity: energy, day before',
    'deleteActivity: energy, day after',
  ])
}, 60_000) // (some 35 changes, 27 answers read after each: 10 s on a laptop at a load of 20)
