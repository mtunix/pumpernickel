// The first run: setup_done for new and existing databases, GET/PUT /api/setup and adding starter content.
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { openDatabase } from '../db.ts'
import { sqliteConnection } from '../platform/orm.ts'
import { getSetting } from '../settings/settings.ts'
import { markSetupDoneIfUsed } from './setup.ts'
import { userEm, userOf } from '../platform/owner.ts'
import { addStarter } from '../training/starter.ts'
import { appWithoutLogin, describeDatabases, firstUserEm, legacyDatabase, testApp, testDatabases } from '../testing/test-databases.ts'
import { Exercise, ExerciseGroup, MuscleGroup, PlanEntry } from '../training/entities.ts'
import { Weight } from '../body/entities.ts'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T12:00:00') }) // Wednesday 16 December
})
afterEach(() => vi.useRealTimers())

const newApp = async () => (await testApp()).app

/** Every row of the tables starter content writes to, to compare before and after. */
async function snapshot(app: ReturnType<typeof appWithoutLogin>) {
  const { body } = await request(app).get('/api/export.json')
  return JSON.stringify([body.muscle_groups, body.exercises, body.exercise_groups, body.plans, body.plan_entries])
}

// /api/setup passes on /api/foods/status: here no foods.db, food country Germany (the default).
const noFoods = { databaseMissing: true, country: { code: 'DE', name: 'Germany', generic: 'bls' }, databaseCountry: null }

describe('setup', () => {
  test('a new database needs the setup until it is done; uses are kept', async () => {
    const app = await newApp()
    // (AUTH=none: the first user's, an admin: the instance's steps too, until done.)
    await request(app).get('/api/setup').expect(200, { needed: true, uses: null, instanceSteps: true, foods: noFoods })

    await request(app)
      .put('/api/setup')
      .send({ uses: { training: true, nutrition: false } })
      .expect(200, { needed: true, uses: { training: true, nutrition: false }, instanceSteps: true, foods: noFoods })
    await request(app).put('/api/setup').send({ done: true }).expect(200)
    await request(app)
      .get('/api/setup')
      .expect(200, { needed: false, uses: { training: true, nutrition: false }, instanceSteps: false, foods: noFoods })
  })

  test('refuses what it does not understand', async () => {
    const app = await newApp()
    await request(app).put('/api/setup').send({ done: false }).expect(400)
    await request(app)
      .put('/api/setup')
      .send({ uses: { training: 'yes' } })
      .expect(400)
    expect((await request(app).get('/api/setup')).body.needed).toBe(true)
  })

  test.each([
    [
      'a profile',
      "INSERT INTO profile (valid_from, sex, birth_date, height_cm, pal, goal, goal_mode, rate_pct, fixed_kcal, macro_mode, protein_per_kg, fat_per_kg, protein_pct, carbs_pct, fat_pct, activity_share, fibre_min_g, salt_max_g, sugar_max_pct, saturated_fat_max_pct, tdee_mode) VALUES ('2026-01-01', 'female', '1990-01-01', 170, 1.4, 'maintain', 'rate', 0, 0, 'perKg', 2, 0.8, 30, 40, 30, 0.5, 30, 6, 10, 10, 'formula')",
    ],
    ['an exercise', "INSERT INTO exercises (name) VALUES ('Squat')"],
    ['a logged set', "INSERT INTO exercises (name) VALUES ('Squat'); INSERT INTO set_logs VALUES ('2026-01-01', 1, 1)"],
    ['a weigh-in', "INSERT INTO weights (date, kg) VALUES ('2026-01-01', 70)"],
    [
      'a diary entry',
      "INSERT INTO diary_entries (date, meal, name, kcal, created_at, sort) VALUES ('2026-01-01', 'breakfast', 'Quick add', 300, '2026-01-01T08:00:00Z', 1)",
    ],
  ])('an existing database with %s skips the setup', async (_what, sql) => {
    const path = join(tmpdir(), `training-setup-test-${process.pid}.db`)
    rmSync(path, { force: true })
    const old = legacyDatabase(path)
    old.exec(`DROP TABLE app_settings; ${sql}`) // as before app_settings existed
    old.close()

    const app = appWithoutLogin(await openDatabase(path))
    expect((await request(app).get('/api/setup')).body.needed).toBe(false)
    rmSync(path)
  })

  test('an existing database whose app_settings came from another setting first still skips the setup', async () => {
    const path = join(tmpdir(), `training-setup-other-test-${process.pid}.db`)
    rmSync(path, { force: true })
    // As on an install that got the food country setting before the wizard existed: the table is there, the check not.
    const old = legacyDatabase(path)
    old.exec(`INSERT INTO app_settings VALUES ('food_country', '"DE"'); INSERT INTO exercises (name) VALUES ('Squat')`)
    old.close()
    expect((await request(appWithoutLogin(await openDatabase(path))).get('/api/setup')).body.needed).toBe(false)
    rmSync(path)
  })

  test('an existing but unused database still gets the setup', async () => {
    const path = join(tmpdir(), `training-setup-empty-test-${process.pid}.db`)
    rmSync(path, { force: true })
    const old = legacyDatabase(path)
    old.exec('DROP TABLE app_settings')
    old.close()
    expect((await request(appWithoutLogin(await openDatabase(path))).get('/api/setup')).body.needed).toBe(true)
    rmSync(path)
  })

  test('data added later does not end a setup that is still open (only the wizard does)', async () => {
    const path = join(tmpdir(), `training-setup-later-test-${process.pid}.db`)
    rmSync(path, { force: true })
    const first = await openDatabase(path)
    ;(await sqliteConnection(first)).exec("INSERT INTO exercises (name, user_id) VALUES ('Squat', (SELECT id FROM users))")
    await first.close()
    expect((await request(appWithoutLogin(await openDatabase(path))).get('/api/setup')).body.needed).toBe(true)
    rmSync(path)
  })
})

describe('starter content', () => {
  test('a template adds the groups, its exercises and its days to the plan of today', async () => {
    const app = await newApp()
    const { body } = await request(app).post('/api/setup/starter').send({ template: 'full-body' }).expect(200)
    expect(body).toEqual({ groups: 12, exercises: 16, entries: 16 })

    const groups = (await request(app).get('/api/groups')).body.map((g: { name: string }) => g.name)
    expect(groups).toEqual([
      'Chest',
      'Shoulders',
      'Triceps',
      'Back & lats',
      'Biceps',
      'Quads',
      'Glutes',
      'Hamstrings',
      'Calves',
      'Core',
      'Fingers & forearms',
      'Rotator cuff',
    ])
    const exercises = (await request(app).get('/api/exercises')).body
    const squat = exercises.find((e: { name: string }) => e.name === 'Back squat')
    expect(squat).toMatchObject({ groupIds: [6, 7], track: 'weighted', measure: 'reps', archived: false })
    const plank = exercises.find((e: { name: string }) => e.name === 'Plank')
    expect(plank).toMatchObject({ groupIds: [10], track: 'amount', measure: 'seconds' })

    // Monday, in the template's order.
    const plan = (await request(app).get('/api/plan')).body
    const monday = plan.filter((e: { weekday: number }) => e.weekday === 1)
    const name = (id: number) => exercises.find((e: { id: number }) => e.id === id).name
    expect(monday.map((e: { exerciseId: number; sets: string; reps: string }) => `${name(e.exerciseId)} ${e.sets} × ${e.reps}`)).toEqual([
      'Back squat 3 × 6–10',
      'Bench press 3 × 6–10',
      'Barbell row 3 × 8–12',
      'Lateral raise 2 × 12–15',
      'Plank 2 × 30–45 s',
    ])
    expect(new Set(plan.map((e: { weekday: number }) => e.weekday))).toEqual(new Set([1, 3, 5]))

    // The minutes and activity a set counts as.
    const activities = (await request(app).get('/api/training-activities')).body
    expect(activities.find((e: { exerciseId: number }) => e.exerciseId === squat.id)).toMatchObject({ activityCode: '02054', minutesPerSet: 4 })
  })

  test('the library adds its common exercises; asking twice changes nothing the second time', async () => {
    const app = await newApp()
    const first = (await request(app).post('/api/setup/starter').send({ template: 'own', library: true }).expect(200)).body
    expect(first.groups).toBe(12)
    expect(first.exercises).toBe(46)
    expect(first.entries).toBe(0)
    const before = await snapshot(app)
    await request(app).post('/api/setup/starter').send({ template: 'own', library: true }).expect(200, { groups: 0, exercises: 0, entries: 0 })
    expect(await snapshot(app)).toBe(before)
  })

  test('a template into a plan with entries is refused and changes nothing', async () => {
    const app = await newApp()
    await request(app).post('/api/setup/starter').send({ template: 'bodyweight' }).expect(200)
    const before = await snapshot(app)
    const { body } = await request(app).post('/api/setup/starter').send({ template: 'climber', library: true }).expect(409)
    expect(body.error).toMatch(/has entries/)
    expect(await snapshot(app)).toBe(before)
    // The same template again: refused as well, nothing doubled.
    await request(app).post('/api/setup/starter').send({ template: 'bodyweight' }).expect(409)
    expect(await snapshot(app)).toBe(before)
  })

  test('an exercise of the same name is left as it is, and the plan uses it', async () => {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Arms' })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Push-up', groupIds: [1] })
      .expect(201)
    await request(app)
      .put('/api/exercises/1')
      .send({ name: 'Push-up', groupIds: [1], measure: 'reps', archived: false, track: 'sets' })

    await request(app).post('/api/setup/starter').send({ template: 'bodyweight' }).expect(200)
    const pushUp = (await request(app).get('/api/exercises')).body.find((e: { name: string }) => e.name === 'Push-up')
    expect(pushUp).toMatchObject({ id: 1, groupIds: [1], track: 'sets', easier: null })
    const groups = (await request(app).get('/api/groups')).body
    expect(groups[0]).toEqual({ id: 1, name: 'Arms' })
    const plan = (await request(app).get('/api/plan')).body
    expect(plan.filter((e: { exerciseId: number }) => e.exerciseId === 1).map((e: { weekday: number }) => e.weekday)).toEqual([1, 5])
  })

  test('bouldering added from the library notes boulders per colour; one you have keeps what it logs', async () => {
    const app = await newApp()
    const bouldering = async () => (await request(app).get('/api/exercises')).body[0]
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['bouldering'] })
      .expect(200)
    expect(await bouldering()).toMatchObject({ name: 'Bouldering', libraryId: 'bouldering', track: 'climbs', ownEffort: true })

    await request(app)
      .put('/api/exercises/1')
      .send({ ...(await bouldering()), track: 'sets' })
      .expect(200)
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['bouldering'] })
      .expect(200)
    expect(await bouldering()).toMatchObject({ id: 1, track: 'sets' })
  })

  test('an archived exercise of the same name stays out of the plan', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
    await request(app).put('/api/exercises/1').send({ name: 'Bouldering', groupIds: [], measure: 'reps', archived: true })
    const { body } = await request(app).post('/api/setup/starter').send({ template: 'climber' }).expect(200)
    const plan = (await request(app).get('/api/plan')).body
    expect(plan.some((e: { exerciseId: number }) => e.exerciseId === 1)).toBe(false)
    expect(body.entries).toBe(plan.length)
  })

  test('a plan on the days picked, with the climbing days and the length of a session', async () => {
    const app = await newApp()
    const week = { days: [2, 4], climbing: { days: [4, 6], minutes: 90 } }
    await request(app).post('/api/setup/starter').send({ template: 'climber', week }).expect(200)
    const plan: { weekday: number; reps: string; minutes: number | null }[] = (await request(app).get('/api/plan')).body
    const on = (day: number) => plan.filter(({ weekday }) => weekday === day).map(({ reps, minutes }) => [reps, minutes])
    expect([...new Set(plan.map(({ weekday }) => weekday))]).toEqual([2, 4, 6])
    expect(on(4)).toHaveLength(7)
    expect(on(4).at(-1)).toEqual(['90 min', 90]) // after the workout
    expect(on(6)).toEqual([['90 min', 90]])
  })

  test('without a week, the plan’s own days; bouldering is 120 minutes', async () => {
    const app = await newApp()
    await request(app).post('/api/setup/starter').send({ template: 'climber-6-day' }).expect(200)
    const plan: { weekday: number; minutes: number | null }[] = (await request(app).get('/api/plan')).body
    expect(plan.filter(({ minutes }) => minutes !== null).map(({ weekday, minutes }) => [weekday, minutes])).toEqual([
      [2, 120],
      [4, 120],
      [7, 120],
    ])
  })

  test('a week that does not suit the plan, or without a plan, adds nothing', async () => {
    const app = await newApp()
    for (const body of [
      { template: 'full-body', week: { days: [1, 2] } },
      { template: 'full-body', week: null },
      { template: 'climber', week: { days: [1, 2] } },
      { groups: true, week: { days: [1] } },
    ])
      await request(app).post('/api/setup/starter').send(body).expect(400)
    expect((await request(app).get('/api/groups')).body).toEqual([])
  })

  test('single library exercises bring only the groups they train', async () => {
    const app = await newApp()
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['Goblet squat', 'Plank'] })
      .expect(200, { groups: 3, exercises: 2, entries: 0 })
    expect((await request(app).get('/api/groups')).body.map((g: { name: string }) => g.name)).toEqual(['Quads', 'Glutes', 'Core'])
    await request(app).post('/api/setup/starter').send({ groups: true }).expect(200, { groups: 9, exercises: 0, entries: 0 })
  })

  test('a library exercise is known by its id: renamed by you it is not added again, and a plan uses it', async () => {
    const app = await newApp()
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['push-up'] })
      .expect(200, { groups: 3, exercises: 1, entries: 0 })
    const [pushUp] = (await request(app).get('/api/exercises')).body
    expect(pushUp).toMatchObject({ id: 1, name: 'Push-up', libraryId: 'push-up' })
    await request(app)
      .put('/api/exercises/1')
      .send({ ...pushUp, name: 'Floor press-ups' })
      .expect(200)

    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['push-up'] })
      .expect(200, { groups: 0, exercises: 0, entries: 0 })
    await request(app).post('/api/setup/starter').send({ template: 'bodyweight' }).expect(200)
    expect((await request(app).get('/api/exercises')).body.map((e: { name: string }) => e.name)).not.toContain('Push-up')
    const plan = (await request(app).get('/api/plan')).body
    expect(plan.filter((e: { exerciseId: number }) => e.exerciseId === 1).map((e: { weekday: number }) => e.weekday)).toEqual([1, 5])
  })

  test('a band-assisted exercise asks for bands, which help', async () => {
    const app = await newApp()
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['band-assisted-pull-up', 'band-row'] })
      .expect(200)
    expect((await request(app).get('/api/exercises')).body).toMatchObject([
      { name: 'Band-assisted pull-up', track: 'bands', assisted: true },
      { name: 'Band row', track: 'bands', assisted: false },
    ])
  })

  test('a name taken by another library exercise you renamed: the one of the name is added under another name of it', async () => {
    const app = await newApp()
    const starter = (body: object) => request(app).post('/api/setup/starter').send(body).expect(200)
    await starter({ exercises: ['dumbbell-bench-press'] })
    const [dumbbells] = (await request(app).get('/api/exercises')).body
    await request(app)
      .put('/api/exercises/1')
      .send({ ...dumbbells, name: 'Bench press' })
      .expect(200)

    await starter({ template: 'upper-lower' })
    const exercises: { id: number; name: string; libraryId: string }[] = (await request(app).get('/api/exercises')).body
    expect(exercises.find((e) => e.id === 1)).toMatchObject({ name: 'Bench press', libraryId: 'dumbbell-bench-press' }) // left as it is
    const barbell = exercises.find((e) => e.libraryId === 'bench-press')!
    expect(barbell.name).toBe('Barbell bench press')
    const plan: { weekday: number; exerciseId: number }[] = (await request(app).get('/api/plan')).body
    expect(plan).toHaveLength(22)
    expect(new Set(plan.map((e) => `${e.weekday} ${e.exerciseId}`)).size).toBe(plan.length) // each once a day
    expect(plan.filter((e) => e.exerciseId === barbell.id).length).toBeGreaterThan(0)

    // Asking again finds it by its id.
    expect((await starter({ exercises: ['bench-press'] })).body).toEqual({ groups: 0, exercises: 0, entries: 0 })
  })

  test('an exercise you have by its name alone is not added again, nor linked', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Plank', groupIds: [] }).expect(201)
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['plank'] })
      .expect(200, { groups: 1, exercises: 0, entries: 0 })
    expect((await request(app).get('/api/exercises')).body).toMatchObject([{ name: 'Plank', groupIds: [], libraryId: null }])
  })

  test('a template goes into the plan that applies today, not a later or earlier one', async () => {
    const app = await newApp()
    await request(app).put('/api/plans/1').send({ startsOn: '2026-12-01' })
    await request(app).post('/api/plans').send({ startsOn: '2027-01-04' }).expect(201)
    await request(app).post('/api/setup/starter').send({ template: 'upper-lower' }).expect(200)
    expect((await request(app).get('/api/plan?plan=1')).body.length).toBe(22)
    expect((await request(app).get('/api/plan?plan=2')).body).toEqual([])
  })

  test('refuses unknown templates and exercises', async () => {
    const app = await newApp()
    await request(app).post('/api/setup/starter').send({ template: 'marathon' }).expect(400)
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['Not an exercise'] })
      .expect(400)
    await request(app).post('/api/setup/starter').send({ library: 'yes' }).expect(400)
    await request(app).get('/api/exercises').expect(200, [])
  })

  test('starter content does not end the setup', async () => {
    const app = await newApp()
    await request(app).post('/api/setup/starter').send({ template: 'full-body' }).expect(200)
    expect((await request(app).get('/api/setup')).body.needed).toBe(true)
  })
})

// The ORM's writes read back on every database.
describeDatabases(testDatabases)('on $name', (database) => {
  test('starter content: new rows counted, their ids linked, a same-named row left as it is', async () => {
    const { orm } = await database.open()
    const em = await firstUserEm(orm)
    await em.insert(MuscleGroup, { name: 'Arms' })
    await em.insert(Exercise, { name: 'Back squat', archived: 1 })

    expect(await addStarter(em, { template: 'full-body' })).toEqual({ groups: 12, exercises: 15, entries: 15 })
    const read = await firstUserEm(orm)
    const groups = await read.find(MuscleGroup, {}, { orderBy: { id: 'asc' } })
    expect(groups.map((g) => `${g.id} ${g.name}`).slice(0, 4)).toEqual(['1 Arms', '2 Chest', '3 Shoulders', '4 Triceps'])
    // (Postgres's ids may skip one where ON CONFLICT DO NOTHING inserted nothing: the sequence moves on anyway.)
    const bench = await read.findOneOrFail(Exercise, { name: 'Bench press' })
    expect(bench).toMatchObject({ archived: 0, track: 'weighted', measure: 'reps', activityCode: '02054', minutesPerSet: 4 })
    const benchGroups = await read.find(ExerciseGroup, { exerciseId: bench.id }, { orderBy: { groupId: 'asc' } })
    expect(benchGroups.map((link) => link.groupId)).toEqual([2, 3, 4])
    expect(await read.count(ExerciseGroup, { exerciseId: 1 })).toBe(0) // the archived squat is left as it was
    const names = new Map((await read.find(Exercise, {})).map((e) => [e.id, e.name]))
    const monday = await read.find(PlanEntry, { weekday: 1 }, { orderBy: { position: 'asc' } })
    expect(monday.map((e) => [e.planId, e.position, names.get(e.exerciseId), e.sets, e.reps, e.notes, e.optional])).toEqual([
      [1, 2, 'Bench press', '3', '6–10', '', 0], // position 1 was the archived squat
      [1, 3, 'Barbell row', '3', '8–12', '', 0],
      [1, 4, 'Lateral raise', '2', '12–15', '', 0],
      [1, 5, 'Plank', '2', '30–45 s', '', 0],
    ])

    const counts = async () => [await read.count(MuscleGroup), await read.count(Exercise), await read.count(ExerciseGroup), await read.count(PlanEntry)]
    const before = await counts()
    expect(await addStarter(em, { template: 'full-body', library: true })).toEqual({ refused: 'plan not empty' })
    expect(await counts()).toEqual(before)
    expect(await addStarter(em, { exercises: ['Back squat', 'Bench press'] })).toEqual({ groups: 0, exercises: 0, entries: 0 })
    expect(await counts()).toEqual(before)
  })

  test('of several exercises linked to one of the library, a plan takes one not archived, of these the one of its name, else the oldest', async () => {
    const { orm } = await database.open()
    const em = await firstUserEm(orm)
    const insert = async (name: string, libraryId: string, archived = 0) => Number(await em.insert(Exercise, { name, libraryId, archived }))
    await insert('Squat, paused', 'back-squat')
    const squat = await insert('Back squat', 'back-squat')
    await insert('Old bench', 'bench-press', 1)
    const bench = await insert('Bench', 'bench-press')
    await insert('Bench, narrow', 'bench-press')
    await insert('Rows', 'barbell-row', 1) // its only one, archived: out of the plan
    await insert('Plank', 'plank', 1)
    await insert('Plank on the elbows', 'plank') // (the one of its name is archived)
    await insert('Lateral raise', 'not-in-this-version') // its name is taken, though linked to none known: used by its name

    expect(await addStarter(em, { template: 'full-body' })).toEqual({ groups: 12, exercises: 11, entries: 15 })
    const read = await firstUserEm(orm)
    const names = new Map((await read.find(Exercise, {})).map((e) => [e.id, e.name]))
    const monday = await read.find(PlanEntry, { weekday: 1 }, { orderBy: { position: 'asc' } })
    expect(monday.map((e) => names.get(e.exerciseId))).toEqual(['Back squat', 'Bench', 'Lateral raise', 'Plank on the elbows'])
    expect(monday.slice(0, 2).map((e) => e.exerciseId)).toEqual([squat, bench])
  })

  test('a database in use skips the setup', async () => {
    const { orm } = await database.open()
    const em = await firstUserEm(orm)
    await markSetupDoneIfUsed(em)
    expect(await getSetting(em, 'setup_done')).toBeUndefined()
    await em.insert(Weight, { date: '2026-12-16', kg: 80 })
    await markSetupDoneIfUsed(em)
    expect(await getSetting(userEm(orm, userOf(em)), 'setup_done')).toBe(true)
  })
})
